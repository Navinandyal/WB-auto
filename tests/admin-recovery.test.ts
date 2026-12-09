import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';import {createAdminRecovery} from '../src/server/admin-recovery.ts';import {hashPassword,verifyPassword} from '../src/lib/password-auth.ts';
function response(){return {statusCode:200,body:null as any,setHeader(){},status(n:number){this.statusCode=n;return this;},json(v:any){this.body=v;return this;}};}
async function fixture(){const pg=new PGlite();const sql=readFileSync(new URL('../src/db/index.ts',import.meta.url),'utf8').match(/await client.query\(`([\s\S]*?)`\);/)![1];await pg.exec(sql);
 await pg.query("INSERT INTO users(id,uid,email,phone,role,is_active,password_hash) VALUES(1,'one','','+919111111111','business_user',true,$1),(2,'two','two@fixture.invalid','+919222222222','business_user',true,$1),(3,'admin','admin@fixture.invalid','+919333333333','admin',true,$1)",[hashPassword('OldPassword123')]);
 const store:any={query:(sql:string,args:any[])=>pg.query(sql,args),connect:async()=>({query:(sql:string,args:any[])=>pg.query(sql,args),release(){}})};
 const handlers=createAdminRecovery(store);const issue=async(id=1,verified=true,role='admin')=>{const r=response();await handlers.issue({user:{id:3,role},params:{id},body:{identityVerified:verified}},r);return r;};
 const redeem=async(temp:string,mobile='9111111111')=>{const r=response();await handlers.redeem({body:{mobile,temporaryPassword:temp,newPassword:'NewPassword123'}},r);return r;};return {pg,handlers,issue,redeem};}
test('public forgot instructions expose no password; only verified admin can issue business recovery',async()=>{const f=await fixture();try{
 const r=response();await f.handlers.request({},r);assert.equal(r.body.temporaryPassword,undefined);assert.equal(r.body.adminAssisted,true);
 assert.equal((await f.issue(1,true,'business_user')).statusCode,403);assert.equal((await f.issue(1,false)).statusCode,400);assert.equal((await f.issue(3)).statusCode,400);
 assert.equal((await f.pg.query('SELECT * FROM password_reset_requests')).rows.length,0);
 }finally{await f.pg.close();}});
test('temporary password works once, is hashed, preserves other users and logs no secret',async()=>{const f=await fixture();try{
 const issue=await f.issue();assert.equal(issue.statusCode,200);const temporary=issue.body.temporaryPassword;assert.equal(temporary.length,16);
 const stored:any=(await f.pg.query('SELECT code_hash FROM password_reset_requests')).rows[0];assert.notEqual(stored.code_hash,temporary);assert.ok(verifyPassword(temporary,stored.code_hash));
 assert.equal((await f.redeem(temporary,'9222222222')).statusCode,400);
 assert.equal((await f.redeem(temporary)).statusCode,200);assert.equal((await f.redeem(temporary)).statusCode,400);
 const users:any=(await f.pg.query('SELECT id,password_hash FROM users ORDER BY id')).rows;assert.ok(verifyPassword('NewPassword123',users[0].password_hash));assert.ok(verifyPassword('OldPassword123',users[1].password_hash));assert.ok(!verifyPassword(temporary,users[0].password_hash));
 assert.ok(!JSON.stringify((await f.pg.query('SELECT * FROM audit_logs')).rows).includes(temporary));
 }finally{await f.pg.close();}});
test('reissue invalidates earlier passwords, expiry and five wrong guesses block recovery',async()=>{const f=await fixture();try{
 const old=(await f.issue()).body.temporaryPassword;const current=(await f.issue()).body.temporaryPassword;
 assert.equal((await f.redeem(old)).statusCode,400);assert.equal((await f.redeem(current)).statusCode,200);
 const expired=(await f.issue()).body.temporaryPassword;await f.pg.exec("UPDATE password_reset_requests SET expires_at=NOW()-INTERVAL '1 minute'");assert.equal((await f.redeem(expired)).statusCode,400);
 const locked=(await f.issue()).body.temporaryPassword;for(let i=0;i<5;i++)assert.equal((await f.redeem('wrong')).statusCode,400);assert.equal((await f.redeem(locked)).statusCode,400);
 }finally{await f.pg.close();}});
