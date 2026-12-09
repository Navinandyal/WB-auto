import test from 'node:test';
import assert from 'node:assert/strict';
import {createMediaVerifier} from '../src/server/media-check.ts';
import {WhatsAppService} from '../src/server/whatsapp.ts';
import {sendRetryPlan} from '../src/server/send-retry.ts';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {users,messageTemplates} from '../src/db/schema.ts';
import {accountStatusSelect,approvedTemplateIdentity} from '../src/server/traffic-projections.ts';
import {readFile} from 'node:fs/promises';
const input={phoneNumberId:'phone-one',accessToken:'token-one',apiVersion:'v26.0',mediaId:'123456789',format:'VIDEO'};
const json=(value:any,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});

test('200 media template recipients require 200 sends but only one attachment metadata request',async()=>{
 const original=globalThis.fetch;let metadata=0,sends=0;
 globalThis.fetch=async(url,options)=>{
  if(String(url).includes('/messages')){sends++;return json({messages:[{id:`wamid.fixture.${sends}`}],contacts:[{wa_id:'919876543210'}]});}
  metadata++;assert.equal(options?.method,undefined);return json({id:'123456789',mime_type:'video/mp4'});
 };
 try{
  for(let i=0;i<200;i++){
   const result=await WhatsAppService.sendTemplateMessage({phoneNumberId:input.phoneNumberId,accessToken:input.accessToken,apiVersion:input.apiVersion,recipientPhone:`+9198${String(i).padStart(8,'0')}`,templateName:'video_bulk_test',templateLanguage:'en_US',variables:{__header_media_id:input.mediaId},templateComponents:[{type:'HEADER',format:'VIDEO'},{type:'BODY',text:'Hello'}]});
   assert.equal(result.success,true);assert.ok(result.whatsappMessageId);
  }
  assert.equal(sends,200);assert.equal(metadata,1);
 }finally{globalThis.fetch=original;}
});

test('media verification coalesces requests, isolates credentials/phone/format and expires successful checks',async()=>{
 let calls=0,now=1;const verify=createMediaVerifier(async()=>{calls++;return json({id:input.mediaId,mime_type:'video/mp4'});},()=>now);
 assert.ok((await Promise.all(Array.from({length:200},()=>verify(input)))).every(r=>r.success));assert.equal(calls,1);
 await verify({...input,accessToken:'changed'});await verify({...input,phoneNumberId:'other'});assert.equal(calls,3);
 const wrong=await verify({...input,format:'DOCUMENT'});assert.equal(wrong.success,false);assert.equal(calls,4);
 now+=300001;await verify(input);assert.equal(calls,5);
});

test('pre-send media network/rate failures retry with a bound; invalid media and uncertain sends do not',async()=>{
 let calls=0;const verify=createMediaVerifier(async()=>{calls++;return json({},429);});
 for(let n=0;n<2;n++){const r=await verify(input);assert.equal(r.success,false);if(!r.success){assert.equal(r.errorCode,'MEDIA_CHECK_TEMPORARY');assert.ok(sendRetryPlan(r.errorCode,{}));}}
 assert.equal(calls,2,'failed checks must never be cached');
 assert.equal(sendRetryPlan('MEDIA_CHECK_TEMPORARY',{__send_retry_count:'3'}),null);
 for(const code of ['MEDIA_UNAVAILABLE','MEDIA_TYPE_MISMATCH','131049','SEND_OUTCOME_UNKNOWN'])assert.equal(sendRetryPlan(code,{}),null);
 const invalid=createMediaVerifier(async()=>json({},404));const r=await invalid(input);assert.equal(r.success,false);if(!r.success)assert.equal(r.errorCode,'MEDIA_UNAVAILABLE');
});

test('status/count reads do not transfer multi-megabyte profile or template attachments',async()=>{
 const pg=new PGlite();const db=drizzle(pg);
 try{
  const source=await readFile(new URL('../src/db/index.ts',import.meta.url),'utf8');await pg.exec(source.match(/await client.query\(`([\s\S]*?)`\);/)![1]);
  await db.insert(users).values({id:1,uid:'test',email:'traffic@example.test',businessLogoData:'A'.repeat(2_000_000),isActive:true,approvalStatus:'ACTIVE'});
  await db.insert(messageTemplates).values({ownerUserId:1,name:'video',language:'en_US',category:'MARKETING',status:'APPROVED',metaTemplateId:'meta-fixture',components:[{type:'HEADER',greetsync_media_preview:{dataBase64:'B'.repeat(2_000_000)}}]});
  const accounts=await db.select(accountStatusSelect).from(users);const templates=await db.select(approvedTemplateIdentity).from(messageTemplates);
  assert.deepEqual(Object.keys(accounts[0]).sort(),['approvalStatus','id','isActive']);assert.deepEqual(templates,[{metaTemplateId:'meta-fixture'}]);assert.ok(JSON.stringify({accounts,templates}).length<256);
  const [stored]:any=await db.select({logo:users.businessLogoData}).from(users);assert.equal(stored.logo.length,2_000_000);
 }finally{await pg.close();}
});

test('bulk report returns exact failure codes for at most 200 records without reading recipients or media',async()=>{
 const {recentSendReport}=await import('../tools/bulk-send-report.mjs');const pg=new PGlite();
 try{
  await pg.exec(`CREATE TABLE automations(id int,owner_user_id int,status text,created_at timestamp);CREATE TABLE messages(id int,automation_id int,owner_user_id int,error_code text);
   INSERT INTO automations SELECT n,1,CASE WHEN n>195 THEN 'FAILED' ELSE 'DELIVERED' END,NOW() FROM generate_series(1,205) n;
   INSERT INTO messages SELECT n,n,1,'131049' FROM generate_series(196,205) n;
   INSERT INTO messages VALUES(999,205,2,'wrong-owner');`);
  const report=await recentSendReport({query:(q:string)=>pg.query(q)});assert.equal(report.total,200);assert.equal(report.statuses.DELIVERED,190);assert.equal(report.statuses.FAILED,10);assert.deepEqual(report.metaErrors,{'131049':10});assert.equal(report.failedRecords.length,10);
  assert.deepEqual(Object.keys(report.failedRecords[0]).sort(),['id','metaErrorCode','status']);
 }finally{await pg.close();}
});
