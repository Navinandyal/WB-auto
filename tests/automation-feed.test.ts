import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {sql} from 'drizzle-orm';
import {readFile} from 'node:fs/promises';
import * as schema from '../src/db/schema.ts';
import {templateListSelect,compactComponents,compactSnapshot,confirmedAutomationRows,readAutomationStatuses} from '../src/server/automation-read.ts';

test('PostgreSQL projections exclude inline media before network transfer while preserving message text, buttons and location',async()=>{
 const pg=new PGlite();const db=drizzle(pg);
 try{
  const source=await readFile(new URL('../src/db/index.ts',import.meta.url),'utf8');await pg.exec(source.match(/await client.query\(`([\s\S]*?)`\);/)![1]);
  await db.insert(schema.users).values({id:1,uid:'one',email:'one@example.test'});
  const components=[{type:'HEADER',format:'VIDEO',example:{header_handle:['meta-handle']},greetsync_media_preview:{dataBase64:'A'.repeat(2_000_000)}},{type:'BODY',text:'Hi {{1}}'},{type:'BUTTONS',buttons:[{type:'URL',url:'https://example.test',text:'View'}]}];
  await db.insert(schema.messageTemplates).values({id:1,ownerUserId:1,name:'fixture',language:'en_US',category:'MARKETING',status:'APPROVED',components});
  const [row]:any=await db.select({components:compactComponents(schema.messageTemplates.components),snapshot:compactSnapshot(sql`jsonb_build_object('name','historical','components',${schema.messageTemplates.components})`)}).from(schema.messageTemplates);
  assert.equal(row.components[0].greetsync_media_preview,undefined);assert.deepEqual(row.components[0].example,{header_handle:['meta-handle']});assert.equal(row.components[1].text,'Hi {{1}}');assert.equal(row.components[2].buttons[0].text,'View');
  assert.equal(row.snapshot.name,'historical');assert.deepEqual(row.snapshot.components,row.components);
  assert.ok(JSON.stringify(row).length<JSON.stringify(components).length/100);
  const [listed]:any=await db.select(templateListSelect).from(schema.messageTemplates);assert.equal(listed.name,'fixture');assert.equal(listed.components[0].greetsync_media_preview,undefined);assert.equal(listed.components[1].text,'Hi {{1}}');assert.ok(JSON.stringify(listed).length<10000);
  const [stored]:any=await db.select({components:schema.messageTemplates.components}).from(schema.messageTemplates);assert.equal(stored.components[0].greetsync_media_preview.dataBase64.length,2_000_000);
 }finally{await pg.close();}
});
test('confirmed creation response retains each real recipient/id/status without inventing delivery',()=>{
 const snapshot={name:'offer',components:[{type:'BODY',text:'Hi {{1}}'}]};
 const rows=confirmedAutomationRows([{id:41,contactId:7,status:'SCHEDULED',templateSnapshot:snapshot},{id:42,contactId:8,status:'FAILED',errorMessage:'Meta rejected'}],{name:'offer',language:'en_US',status:'APPROVED'},[{id:7,name:'Asha',phone:'+919000000007',optIn:true},{id:8,name:'Rahul',phone:'+919000000008',optIn:true}]);
 assert.deepEqual(rows.map(r=>[r.id,r.contactName,r.status]),[[41,'Asha','SCHEDULED'],[42,'Rahul','FAILED']]);assert.deepEqual(rows[0].templateSnapshot,snapshot);assert.ok(rows.every(r=>!['SENT','DELIVERED','READ'].includes(r.status)));
});
test('status-only queries enforce business ownership, show webhook updates, and return no template/media/message body',async()=>{
 const pg=new PGlite();const client:any={query:(q:string,v:any[])=>pg.query(q,v)};
 try{
  await pg.exec("CREATE TABLE automations(id int,owner_user_id int,status text,executed_at timestamp,error_message text,updated_at timestamp); INSERT INTO automations VALUES(1,7,'SCHEDULED',NULL,NULL,NOW()),(2,8,'DELIVERED',NOW(),NULL,NOW())");
  assert.deepEqual((await readAutomationStatuses(client,7,'1,2')).map((r:any)=>r.id),[1]);
  await pg.exec("UPDATE automations SET status='DELIVERED',executed_at=NOW() WHERE id=1");const rows=await readAutomationStatuses(client,7,'1');assert.equal(rows[0].status,'DELIVERED');assert.deepEqual(Object.keys(rows[0]).sort(),['id','status','executedAt','errorMessage','updatedAt'].sort());
  assert.equal((await readAutomationStatuses(client,null,'1,2')).length,2);
  for(const ids of ['', '1 OR 1=1','-1',Array(501).fill('1').join(',')])await assert.rejects(readAutomationStatuses(client,7,ids),/1-500/);
 }finally{await pg.close();}
});
