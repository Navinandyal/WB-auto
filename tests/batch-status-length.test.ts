import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {eq} from 'drizzle-orm';
import * as schema from '../src/db/schema.ts';
import {bodyLengthCheck,personalizedBody,resolveRecipientMarkers} from '../src/server/message-length.ts';
import {enqueueSendNowBatch} from '../src/server/bulk-send.ts';
import {readAutomationBatches,readAutomationSummary} from '../src/server/automation-batches.ts';
import {readAutomationPage} from '../src/server/automation-read.ts';
import {WhatsAppService} from '../src/server/whatsapp.ts';

test('personalized length boundaries include all variable values and count Unicode consistently',()=>{
  assert.equal(resolveRecipientMarkers('Hi {{NAME}}', {name:'$& {{phone}}',phone:'123'}), 'Hi $& {{phone}}');
  const components=[{type:'BODY',text:'{{1}}{{business}}'}];
  assert.equal(bodyLengthCheck(components,{'1':'A'.repeat(1023),business:'B'}).valid,true);
  assert.equal(bodyLengthCheck(components,{'1':'A'.repeat(1024),business:'B'}).valid,false);
  assert.equal(bodyLengthCheck([{type:'BODY',text:'{{name}}'}],{body_name:'🎂'.repeat(1024)}).length,1024);
  assert.equal(personalizedBody([{type:'BODY',text:'{{1}} / {{2}}'}],{'1':'$& {{2}}','2':'literal'}),'$& {{2}} / literal');
  assert.equal(personalizedBody([{type:'HEADER',text:'x'.repeat(3000)},{type:'BODY',text:'Hi {{1}}'}],{'1':'Sam'}),'Hi Sam');
});

test('legacy/direct sends reject overlong bodies before any Meta API request',async()=>{
  const original=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;throw new Error('Must not call Meta');};
  try{
    const result=await WhatsAppService.sendTemplateMessage({phoneNumberId:'123',accessToken:'fixture',recipientPhone:'919876543210',
      templateName:'test',templateLanguage:'en',variables:{'1':'Z'.repeat(1025)},templateComponents:[{type:'BODY',text:'{{1}}'}]});
    assert.equal(result.success,false);assert.equal(result.errorCode,'BODY_TOO_LONG');assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});

test('batch counts span all recipients, isolate tenants, paginate and expose failed personalized messages',async()=>{
  const pg=new PGlite();
  try{
    const source=await readFile(new URL('../src/db/index.ts',import.meta.url),'utf8');
    await pg.exec(source.match(/await client.query\(`([\s\S]*?)`\);/)![1]);
    const db=drizzle(pg,{schema});
    await db.insert(schema.users).values([{id:1,uid:'first',email:'first@test.invalid'},{id:2,uid:'second',email:'second@test.invalid'}]);
    const contacts=await db.insert(schema.contacts).values(Array.from({length:61},(_,i)=>({ownerUserId:1,name:`Contact ${i}`,phone:`+91980000${String(i).padStart(4,'0')}`,optIn:true}))).returning();
    const [template]=await db.insert(schema.messageTemplates).values({ownerUserId:1,name:'birthday',category:'MARKETING',language:'en',status:'APPROVED',components:[{type:'BODY',text:'{{1}}'}]}).returning();
    let reserved=0;
    const recipients=contacts.map((contact,i)=>({contact,vars:{'1':'A'.repeat(i===60?1025:1024),__audience_label:'Birthday group'}}));
    const rows=await enqueueSendNowBatch(db,1,'batch_length_001',template,recipients,async n=>{reserved+=n;});
    assert.equal(reserved,60);assert.equal(rows.filter(r=>r.status==='FAILED').length,1);
    assert.match(rows.at(-1)!.error!,/1025/);
    await enqueueSendNowBatch(db,1,'batch_length_001',template,recipients,async()=>assert.fail('Replay must not reserve quota'));
    await db.update(schema.automations).set({status:'DELIVERED'}).where(eq(schema.automations.id,rows[0].automationId));
    await db.update(schema.automations).set({status:'ACCEPTED'}).where(eq(schema.automations.id,rows[1].automationId));
    const adapter={query:(q:string,p:any[])=>pg.query(q,p)};
    const batches=await readAutomationBatches(adapter,1,{});
    assert.equal(batches.items.length,1);assert.equal(batches.items[0].total,61);
    assert.equal(batches.items[0].sent,1);assert.equal(batches.items[0].failed,1);
    assert.equal(batches.items[0].queued,58);assert.equal(batches.items[0].pending,1);
    assert.equal(batches.items[0].label,'Birthday group');
    const totals=await readAutomationSummary(adapter,1);
    assert.deepEqual(totals,{total:61,sent:1,failed:1,queued:58,pending:1,other:0});
    assert.deepEqual(await readAutomationSummary(adapter,2),{total:0,sent:0,failed:0,queued:0,pending:0,other:0});
    assert.equal((await readAutomationBatches(adapter,2,{})).items.length,0);
    const failed=await readAutomationPage(db,1,{batch:'1:batch_length_001',status:'FAILED'});
    assert.equal(failed.items.length,1);assert.match(failed.items[0].errorMessage!,/1025/);
    assert.equal((await readAutomationPage(db,2,{batch:'1:batch_length_001'})).items.length,0);
    const first=await readAutomationPage(db,1,{batch:'1:batch_length_001',limit:50});
    assert.equal(first.items.length,50);assert.ok(first.nextCursor);
    const second=await readAutomationPage(db,1,{batch:'1:batch_length_001',before:first.nextCursor});
    assert.equal(second.items.length,11);
    assert.equal(new Set([...first.items,...second.items].map(row=>row.id)).size,61);
    const sent=await readAutomationPage(db,1,{status:'SENT'});
    assert.equal(sent.items.length,1);assert.equal(sent.items[0].status,'DELIVERED');
    const queued=await readAutomationPage(db,1,{status:'QUEUED',limit:50});
    assert.equal(queued.items.length,50);
    const queuedNext=await readAutomationPage(db,1,{status:'QUEUED',limit:50,before:queued.nextCursor});
    assert.equal(queuedNext.items.length,8);
    assert.equal(queuedNext.nextCursor,null);
    await enqueueSendNowBatch(db,1,'batch_length_002',template,recipients.slice(0,1),async()=>{});
    const page=await readAutomationBatches(adapter,1,{limit:1});
    assert.ok(page.nextCursor);
    assert.equal((await readAutomationBatches(adapter,1,{limit:1,before:page.nextCursor})).items[0].batchKey,'1:batch_length_001');
    await assert.rejects(readAutomationPage(db,1,{batch:'bad'}),/Invalid message batch/);
    await assert.rejects(readAutomationPage(db,1,{status:'bad'}),/Invalid message status/);
    const invalid=recipients.slice(0,1).map(r=>({...r,vars:{...r.vars,'1':'X'.repeat(1025)}}));
    const allFailed=await enqueueSendNowBatch(db,1,'batch_all_invalid',template,invalid,async()=>assert.fail('Invalid rows do not reserve quota'));
    assert.equal(allFailed[0].status,'FAILED');
    const [legacy]=await db.insert(schema.automations).values({ownerUserId:1,contactId:contacts[0].id,templateId:template.id,
      variables:{},scheduledAt:new Date(),timezone:'Asia/Kolkata',status:'PAUSED',sendRequestId:'legacy_message_1'}).returning();
    const legacyBatch=(await readAutomationBatches(adapter,1,{})).items.find((r:any)=>r.batchKey===`single_${legacy.id}`);
    assert.equal(legacyBatch.other,1);
    assert.equal((await readAutomationPage(db,1,{batch:legacyBatch.batchKey,status:'OTHER'})).items[0].id,legacy.id);

  }finally{await pg.close();}
});
