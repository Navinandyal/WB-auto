import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {eq,sql} from 'drizzle-orm';
import {PgDialect} from 'drizzle-orm/pg-core';
import * as schema from '../src/db/schema.ts';
import {enqueueSendNowBatch} from '../src/server/bulk-send.ts';
import {validateAudience,pageOptions,readAutomationPage} from '../src/server/automation-read.ts';
import {fairDueIds} from '../src/server/queue-selection.ts';
import {sendingContactSelect} from '../src/server/traffic-projections.ts';
import {createTrafficMetrics} from '../src/server/traffic-metrics.ts';
import {EventEmitter} from 'node:events';

async function fixture(count:number){
 const pg=new PGlite();const writes:number[]=[];const db=drizzle(pg,{logger:{logQuery(q,params){if(q.startsWith('insert into "automations"'))writes.push(params.length);}}});
 const source=await readFile(new URL('../src/db/index.ts',import.meta.url),'utf8');await pg.exec(source.match(/await client.query\(`([\s\S]*?)`\);/)![1]);
 await db.insert(schema.users).values([{id:1,uid:'one',email:'one@example.test'},{id:2,uid:'two',email:'two@example.test'}]);
 const contacts=await db.insert(schema.contacts).values(Array.from({length:count},(_,n)=>({ownerUserId:1,name:`Customer ${n}`,phone:`+9198${String(n).padStart(8,'0')}`,optIn:true}))).returning();
 const [template]=await db.insert(schema.messageTemplates).values({ownerUserId:1,name:'fixture',status:'APPROVED',category:'MARKETING',language:'en_US',components:[{type:'HEADER',format:'VIDEO',greetsync_media_preview:{dataBase64:'X'.repeat(1_000_000)}},{type:'BODY',text:'Hello {{1}}'}]}).returning();
 const recipients=contacts.map(contact=>({contact,vars:{'1':contact.name}}));
 return {pg,db,writes,template,recipients};
}

test('500, 1000 and 2000 recipient limits accepted; larger/empty audiences rejected',()=>{
 for(const n of [500,1000,2000])assert.doesNotThrow(()=>validateAudience(Array.from({length:n},(_,i)=>i+1)));
 for(const n of [0,2001])assert.throws(()=>validateAudience(Array.from({length:n},(_,i)=>i+1)),/2,000/);
 for(const q of [{limit:101},{limit:0},{before:'bad'},{before:-1}])assert.throws(()=>pageOptions(q));
});

test('2000 scheduled recipients commit in bounded chunks, replay without duplicate quota and roll back every chunk on a late error',async()=>{
 const f=await fixture(2000);
 try{
  const at=new Date(Date.now()+3600000);let reserved=0;
  const rows=await enqueueSendNowBatch(f.db,1,'scheduled_batch_2000',f.template,f.recipients,async n=>{reserved+=n;},{at,timezone:'Asia/Kolkata'});
  assert.equal(rows.length,2000);assert.equal(reserved,2000);assert.equal(f.writes.length,20);assert.ok(f.writes.every(n=>n<2000));
  const replay=await enqueueSendNowBatch(f.db,1,'scheduled_batch_2000',f.template,f.recipients,async()=>assert.fail('Replay reserves nothing'),{at,timezone:'Asia/Kolkata'});
  assert.ok(replay.every((r:any)=>r.replayed));assert.equal(f.writes.length,20);
  const [saved]:any=await f.db.select().from(schema.automations).limit(1);assert.equal(+saved.scheduledAt,+at);assert.equal(saved.timezone,'Asia/Kolkata');assert.equal(saved.templateSnapshot.components[0].greetsync_media_preview,undefined);
  await f.pg.exec("CREATE FUNCTION stop_late_chunk() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.contact_id=1300 THEN RAISE EXCEPTION 'test late failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_chunk BEFORE INSERT ON automations FOR EACH ROW EXECUTE FUNCTION stop_late_chunk();");
  await assert.rejects(enqueueSendNowBatch(f.db,1,'rollback_batch_2000',f.template,f.recipients,async()=>{}));
  assert.equal((await f.db.select({id:schema.automations.id}).from(schema.automations)).length,2000);
 }finally{await f.pg.close();}
});

test('history pages are bounded, exclude media and isolate businesses; keyset pagination does not repeat rows after new inserts',async()=>{
 const f=await fixture(70);
 try{
  await enqueueSendNowBatch(f.db,1,'paged_history',f.template,f.recipients,async()=>{});
  const page=await readAutomationPage(f.db,1,{});assert.equal(page.items.length,50);assert.ok(page.nextCursor);
  assert.equal(page.items[0].templateSnapshot.components[0].greetsync_media_preview,undefined);assert.ok(JSON.stringify(page).length<100000);
  assert.equal((await readAutomationPage(f.db,2,{})).items.length,0);
  await enqueueSendNowBatch(f.db,1,'insert_during_page',f.template,f.recipients.slice(0,1),async()=>{});
  const next=await readAutomationPage(f.db,1,{before:page.nextCursor});assert.equal(next.items.length,20);assert.equal(next.nextCursor,null);assert.equal(new Set([...page.items,...next.items].map(x=>x.id)).size,70);
  await f.db.update(schema.contacts).set({avatarData:'A'.repeat(1_000_000)}).where(eq(schema.contacts.id,1));
  const [contact]:any=await f.db.select(sendingContactSelect).from(schema.contacts).where(eq(schema.contacts.id,1));assert.equal(contact.avatarData,null);assert.equal(contact.name,'Customer 0');
  const {egressAudit}=await import('../tools/egress-audit.mjs');const audit=await egressAudit({query:(q:string)=>f.pg.query(q)});assert.ok(JSON.stringify(audit).length<2000);assert.equal(audit.sources.find((r:any)=>r.source==='contact_avatars')?.stored_bytes,'1000000');
 }finally{await f.pg.close();}
});

test('a 2000-message backlog cannot exclude another business from a 25-job selection',async()=>{
 const pg=new PGlite();
 try{
  await pg.exec("CREATE TABLE automations(id int,owner_user_id int,status text,scheduled_at timestamp,locked_at timestamp);INSERT INTO automations SELECT n,1,'SCHEDULED','2026-01-01',NULL FROM generate_series(1,2000) n;INSERT INTO automations SELECT 2000+n,2,'SCHEDULED','2026-01-02',NULL FROM generate_series(1,1000) n;");
  const compiled=new PgDialect().sqlToQuery(fairDueIds(sql`automations.status='SCHEDULED'`));const {rows}=await pg.query(compiled.sql,compiled.params);
  assert.equal(rows.length,25);assert.equal(rows.filter((r:any)=>r.id<=2000).length,13);assert.equal(rows.filter((r:any)=>r.id>2000).length,12);
 }finally{await pg.close();}
});

test('traffic telemetry reports bytes by route pattern without IDs, tokens, query strings or bodies',()=>{
 const metrics=createTrafficMetrics();const res:any=new EventEmitter();res.statusCode=200;res.getHeader=()=>1234;
 metrics.middleware({method:'GET',route:{path:'/api/automations/:id'},url:'/api/automations/42?secret=private'} as any,res,()=>{});res.emit('finish');
 const data=metrics.snapshot();assert.equal(data.routes[0].bodyBytes,1234);assert.equal(data.routes[0].requests,1);assert.equal(data.routes[0].route,'GET /api/automations/:id');assert.ok(!JSON.stringify(data).includes('private'));
});


test('more than 25 active businesses rotate using persisted claims rather than starving later arrivals',async()=>{
 const pg=new PGlite();
 try{
  await pg.exec("CREATE TABLE automations(id int,owner_user_id int,status text,scheduled_at timestamp,locked_at timestamp);INSERT INTO automations SELECT n,(n-1)/10+1,'SCHEDULED','2026-01-01',NULL FROM generate_series(1,300) n;");
  const q=new PgDialect().sqlToQuery(fairDueIds(sql`automations.status='SCHEDULED'`));
  const first:any=(await pg.query(q.sql,q.params)).rows;
  const ids=first.map((r:any)=>r.id);await pg.query("UPDATE automations SET status='ACCEPTED',locked_at=NOW() WHERE id=ANY($1::int[])",[ids]);
  const next:any=(await pg.query(q.sql,q.params)).rows;
  const businesses=new Set([...first,...next].map((r:any)=>Math.floor((r.id-1)/10)+1));assert.equal(businesses.size,30);
 }finally{await pg.close();}
});
