import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {createPasswordResetHandlers,deliverResetCode} from '../src/server/password-reset.ts';
import {hashPassword,verifyPassword} from '../src/lib/password-auth.ts';
import {drizzle} from 'drizzle-orm/pglite';
import {ensureFixedAdminUser} from '../src/db/users.ts';
import {checkDatabaseConnection,pool} from '../src/db/index.ts';
import {recoverAdmin} from '../tools/recover-admin.mjs';
function response(){return {statusCode:200,body:null as any,status(n:number){this.statusCode=n;return this;},json(body:any){this.body=body;return this;}};}
async function fixture(){
 const db=new PGlite();const src=await readFile(new URL('../src/db/index.ts',import.meta.url),'utf8');await db.exec(src.match(/await client.query\(`([\s\S]*?)`\);/)![1]);
 await db.query("INSERT INTO users(id,uid,phone,email,name,role,is_active,approval_status,password_hash) VALUES(7,'business7','+919876543210','owner@example.com','Owner','BUSINESS_OWNER',true,'ACTIVE',$1),(8,'fixed_admin','+919999999999','admin@example.com','Admin','admin',true,'ACTIVE',$2)",[hashPassword('OldPassword123'),hashPassword('AdminOldPassword123')]);
 const store:any={query:(...args:any[])=>db.query(args[0],args[1]),connect:async()=>({query:(...args:any[])=>db.query(args[0],args[1]),release:()=>{}})};
 let delivered:any;
 const handlers=createPasswordResetHandlers(store,{configured:()=>({}),deliver:async(email:string,code:string,id:string)=>{delivered={email,code,id};}});
 return {db,store,handlers,delivery:()=>delivered};
}
test('password hashes reject malformed/empty stored digests and preserve valid legacy hashes',()=>{
 const good=hashPassword('CorrectPassword');assert.ok(verifyPassword('CorrectPassword',good));assert.ok(!verifyPassword('WrongPassword',good));
 assert.ok(verifyPassword('CorrectPassword',good.split(':').slice(2).join(':')));
 for(const bad of ['salt:','scrypt:v1:salt:','scrypt:v1::','salt:xyz'])assert.equal(verifyPassword('Anything',bad),false);
});
test('email transport requires provider acceptance, never exposes codes/provider secret on failure',async()=>{
 const env:any={RESEND_API_KEY:'fixture-email-private',PASSWORD_RESET_FROM:'GreetSync <support@example.com>'};let body:any;
 await deliverResetCode('owner@example.com','123456','fixture-id',env,async(url:any,init:any)=>{assert.equal(url,'https://api.resend.com/emails');body=JSON.parse(init.body);return new Response(JSON.stringify({id:'email-id'}),{status:200});});
 assert.match(body.text,/123456/);
 await assert.rejects(deliverResetCode('owner@example.com','123456','id',env,async()=>new Response('private-provider-detail',{status:403})),error=>!String(error).includes('private-provider-detail'));
});
test('real database reset request delivers code; wrong code, success, one-time use and admin recovery preserve other users',async()=>{
 const f=await fixture();try{
  const request=response();await f.handlers.request({body:{mobile:'9876543210'}},request);assert.equal(request.statusCode,200);assert.ok(request.body.resetId);assert.equal(request.body.verificationCode,undefined);assert.equal(f.delivery().email,'owner@example.com');
  const wrong=response();await f.handlers.reset({body:{resetId:request.body.resetId,code:f.delivery().code==='111111'?'222222':'111111',newPassword:'ChangedPassword123'}},wrong);assert.equal(wrong.statusCode,400);
  assert.equal((await f.db.query<any>('SELECT attempts FROM password_reset_requests')).rows[0].attempts,1);
  const reset=response();await f.handlers.reset({body:{resetId:request.body.resetId,code:f.delivery().code,newPassword:'ChangedPassword123'}},reset);assert.equal(reset.statusCode,200);
  let users:any=(await f.db.query('SELECT id,password_hash FROM users ORDER BY id')).rows;assert.ok(verifyPassword('ChangedPassword123',users[0].password_hash));
  const replay=response();await f.handlers.reset({body:{resetId:request.body.resetId,code:f.delivery().code,newPassword:'OverwritePassword123'}},replay);assert.equal(replay.statusCode,400);
  await recoverAdmin(f.store,'NewAdminPassword123');
  await ensureFixedAdminUser(drizzle(f.db),true);
  await ensureFixedAdminUser(drizzle(f.db),true);
  users=(await f.db.query('SELECT id,password_hash FROM users ORDER BY id')).rows;
  assert.ok(verifyPassword('ChangedPassword123',users[0].password_hash));assert.ok(verifyPassword('NewAdminPassword123',users[1].password_hash));
 }finally{await f.db.close();}
});
test('no provider never claims code sent; failure invalidates code; repeated requests are throttled',async()=>{
 const f=await fixture();try{
  const noProvider=createPasswordResetHandlers(f.store,{configured:()=>{throw new Error('no provider');}});const missing=response();await noProvider.request({body:{identifier:'owner@example.com'}},missing);assert.equal(missing.statusCode,503);assert.equal(missing.body.code,'RESET_DELIVERY_NOT_CONFIGURED');assert.equal((await f.db.query('SELECT * FROM password_reset_requests')).rows.length,0);
  const fail=createPasswordResetHandlers(f.store,{configured:()=>({}),deliver:async()=>{throw new Error('private details');}});const failed=response();await fail.request({body:{mobile:'9876543210'}},failed);assert.equal(failed.statusCode,503);assert.ok(!JSON.stringify(failed.body).includes('private details'));assert.ok((await f.db.query<any>('SELECT used_at FROM password_reset_requests')).rows[0].used_at);
  for(let i=0;i<2;i++){const r=response();await f.handlers.request({body:{mobile:'9876543210'}},r);assert.equal(r.statusCode,200);}
  const limited=response();await f.handlers.request({body:{mobile:'9876543210'}},limited);assert.equal(limited.statusCode,429);
 }finally{await f.db.close();}
});

test('auth database readiness recovers after a transient failure without rerunning schema or replacing passwords',async()=>{
 const query=pool.query;let calls=0;
 try{(pool as any).query=async()=>{if(++calls===1)throw new Error('fixture outage');return {rows:[{}]};};assert.equal(await checkDatabaseConnection(),false);assert.equal(await checkDatabaseConnection(),true);assert.equal(calls,2);}
 finally{pool.query=query;}
});
