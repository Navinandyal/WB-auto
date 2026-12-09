import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {loadConfiguration} from './deploy-config.mjs';
import {pgClient} from './database-transfer.mjs';
import {hashPassword} from '../src/lib/password-auth.ts';
export async function recoverAdmin(client,password){
 if(!password||password.length<12||password.length>256)throw new Error('Choose an administrator password between 12 and 256 characters.');
 await client.query('BEGIN');
 try{
  const row=(await client.query("SELECT id FROM users WHERE uid='fixed_admin' AND role='admin' FOR UPDATE")).rows[0];
  if(!row)throw new Error('The fixed administrator was not found. No business account was modified.');
  await client.query("UPDATE users SET password_hash=$1,is_active=true,approval_status='ACTIVE' WHERE id=$2",[hashPassword(password),row.id]);
  for(const table of ['refresh_sessions','biometric_credentials'])await client.query(`UPDATE ${table} SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL`,[row.id]);
  await client.query("INSERT INTO audit_logs(action,actor,details) VALUES('ADMIN_PASSWORD_RECOVERED','local-deployment-operator',$1::jsonb)",[JSON.stringify({userId:row.id})]);
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
}
async function main(){
 const password=process.env.GREETSYNC_RECOVERY_PASSWORD;delete process.env.GREETSYNC_RECOVERY_PASSWORD;
 const state=await loadConfiguration(process.cwd());const client=pgClient(state.target);await client.connect();
 try{await recoverAdmin(client,password);console.log('[OK] Administrator password updated. Existing business passwords and data were retained. Sign in using the administrator mobile number and your new password.');}finally{await client.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(()=>{console.error('[ERROR] Admin recovery could not finish. Verify the configured Supabase database is healthy and that the fixed administrator exists.');process.exitCode=1;});
