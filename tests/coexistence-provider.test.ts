import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {saveBusinessNumber} from '../src/server/business-number-binding.ts';
import {automationConnectionReady, effectiveWebhookWaba} from '../src/server/coexistence-policy.ts';
import {requestCoexistenceSync} from '../src/server/coexistence-sync.ts';
import {digestWhatsAppChange} from '../src/server/coexistence.ts';
import {checkAppWebhook} from '../src/server/app-webhook-check.ts';

async function fixture(){
 const pg=new PGlite();
 const migration=readFileSync(new URL('../src/db/index.ts',import.meta.url),'utf8').match(/await client.query\(`([\s\S]*?)`\);/)![1];
 await pg.exec(migration);
 await pg.exec("INSERT INTO users(id,uid,email) VALUES(1,'one','one@test.invalid'),(2,'two','two@test.invalid')");
 const db=drizzle(pg);
 const database={transaction:(fn:any)=>db.transaction(tx=>fn(new Proxy(tx,{get(target,key){if(key==='execute')return async()=>({rows:[]});const value=(target as any)[key];return typeof value==='function'?value.bind(target):value;}})))};
 const store:any={query:async(sql:string,args:any[]=[])=>{const r:any=await pg.query(sql,args);return {...r,rowCount:r.affectedRows??r.rows.length};}};
 store.connect=async()=>({...store,release(){}});
 const connect=(owner:number,phone:string,waba:string)=>saveBusinessNumber(owner,{metaAppId:'app',metaAppSecret:'secret',accessToken:'token',webhookVerifyToken:'verify',phoneNumberId:phone,businessAccountId:waba,onboardingMode:'COEXISTENCE',connectionStatus:'CONNECTING'},false,database);
 return {pg,store,connect};
}

test('two businesses retain distinct sender bindings; reconnect preserves sync and verifier; changing sender is rejected',async()=>{
 const f=await fixture();try{
 await f.connect(1,'phone1','waba1');await f.connect(2,'phone2','waba2');
 await assert.rejects(f.connect(2,'phone1','waba1'),/another GreetSync business/);
 await assert.rejects(f.connect(1,'replacement','waba1'),/existing scheduled messages/);
 await f.store.query("UPDATE whatsapp_accounts SET coexistence_sync_requests=$1,coexistence_sync_status='COMPLETE' WHERE owner_user_id=1",[JSON.stringify({history:'already-requested',smb_app_state_sync:'already-requested'})]);
 const row=await f.connect(1,'phone1','waba1');assert.equal(row.coexistenceSyncStatus,'COMPLETE');assert.equal(row.coexistenceSyncRequests.history,'already-requested');assert.equal(row.webhookVerifyToken,'verify');
 }finally{await f.pg.close();}
});
test('sync claims are durable before the remote call; accepted requests and uncertain timeouts are never repeated',async()=>{
 const f=await fixture();try{
 await f.connect(1,'phone1','waba1');let calls=0;
 await requestCoexistenceSync(f.store,1,'phone1',async type=>{calls++;const r:any=await f.store.query('SELECT coexistence_sync_requests FROM whatsapp_accounts WHERE owner_user_id=1');assert.equal(r.rows[0].coexistence_sync_requests[type].state,'REQUESTING');return {request_id:'request-'+type};});
 await requestCoexistenceSync(f.store,1,'phone1',async()=>{throw new Error('must not run');});assert.equal(calls,2);
 await f.connect(2,'phone2','waba2');let uncertain=0;
 await assert.rejects(requestCoexistenceSync(f.store,2,'phone2',async()=>{uncertain++;throw new Error('timeout after acceptance');}),/not be repeated/);
 await assert.rejects(requestCoexistenceSync(f.store,2,'phone2',async()=>({request_id:'remaining-type'})),/unconfirmed/);assert.equal(uncertain,1);
 await f.store.query("UPDATE whatsapp_accounts SET connection_status='DISCONNECTED' WHERE owner_user_id=1");
 await assert.rejects(requestCoexistenceSync(f.store,1,'phone1',async()=>({})),/Reconnect/);
 }finally{await f.pg.close();}
});
test('nested PARTNER_REMOVED disconnects only its WABA; signed echo replay is idempotent and phone-less data cannot leak',async()=>{
 const f=await fixture();const notices:any[]=[];const notify=async(n:any)=>{notices.push(n);return undefined as any;};
 try{
 await f.connect(1,'phone1','waba1');await f.connect(2,'phone2','waba2');
 await f.store.query("UPDATE whatsapp_accounts SET connection_status='CONNECTED'");
 const echo={field:'smb_message_echoes',value:{metadata:{phone_number_id:'phone1'},message_echoes:[{id:'wamid.fixture',from:'919111111111',to:'919222222222',type:'text',text:{body:'Sent in Business app'}}]}};
 await digestWhatsAppChange('waba1',echo,f.store,notify);await digestWhatsAppChange('waba1',echo,f.store,notify);
 const messages:any=await f.store.query('SELECT owner_user_id,direction,variables FROM messages');assert.equal(messages.rows.length,1);assert.equal(messages.rows[0].owner_user_id,1);assert.equal(messages.rows[0].direction,'OUTBOUND');
 await digestWhatsAppChange('waba2',{...echo,value:{...echo.value,metadata:{}}},f.store,notify);
 assert.equal((await f.store.query('SELECT id FROM messages')).rows.length,1);
 const removal={field:'account_update',value:{event:'PARTNER_REMOVED',waba_info:{waba_id:'waba1'}}};
 assert.equal(effectiveWebhookWaba('provider-business',removal),'waba1');
 await digestWhatsAppChange('provider-business',removal,f.store,notify);
 const rows:any=(await f.store.query('SELECT owner_user_id,connection_status FROM whatsapp_accounts ORDER BY owner_user_id')).rows;
 assert.equal(rows[0].connection_status,'DISCONNECTED');assert.equal(rows[1].connection_status,'CONNECTED');assert.equal(notices.length,1);
 }finally{await f.pg.close();}
});
test('Coexistence only sends when connected and requires all five callback fields',async()=>{
 for(const state of ['DISCONNECTED','CONNECTING','CONNECTION_ERROR','SAVED'])assert.equal(automationConnectionReady({connectionStatus:state,onboardingMode:'COEXISTENCE'}),false);
 assert.equal(automationConnectionReady({connectionStatus:'CONNECTED',onboardingMode:'COEXISTENCE'}),true);
 assert.equal(automationConnectionReady({connectionStatus:'SAVED',onboardingMode:'CLOUD_API'}),true);
 const old=globalThis.fetch;try{
 globalThis.fetch=async()=>new Response(JSON.stringify({data:[{object:'whatsapp_business_account',fields:['messages']}]}));
 const creds={metaAppId:'app',metaAppSecret:'secret',apiVersion:'v26.0'};
 assert.equal((await checkAppWebhook(creds,true)).state,'ACTION_REQUIRED');
 globalThis.fetch=async()=>new Response(JSON.stringify({data:[{object:'whatsapp_business_account',fields:['messages','account_update','history','smb_app_state_sync','smb_message_echoes']}]}));
 assert.equal((await checkAppWebhook(creds,true)).state,'READY');
 }finally{globalThis.fetch=old;}
});
test('expired sync windows and missing acknowledgements cannot silently initiate repeated history requests',async()=>{
 const f=await fixture();try{
 await f.connect(1,'phone1','waba1');let calls=0;
 await f.store.query('UPDATE whatsapp_accounts SET coexistence_sync_requests=$1 WHERE owner_user_id=1',[JSON.stringify({firstConnectedAt:new Date(Date.now()-25*3600000).toISOString()})]);
 await assert.rejects(requestCoexistenceSync(f.store,1,'phone1',async()=>{calls++;return {request_id:'never'};}),/expired/);assert.equal(calls,0);
 await f.connect(2,'phone2','waba2');
 await assert.rejects(requestCoexistenceSync(f.store,2,'phone2',async()=>({success:true})),/unconfirmed/);
 const row:any=(await f.store.query('SELECT coexistence_sync_requests FROM whatsapp_accounts WHERE owner_user_id=2')).rows[0];assert.equal(row.coexistence_sync_requests.smb_app_state_sync.state,'OUTCOME_UNKNOWN');
 }finally{await f.pg.close();}
});
