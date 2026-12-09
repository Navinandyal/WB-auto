import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {loadConfiguration} from './deploy-config.mjs';
import {pgClient} from './database-transfer.mjs';

// Read-only and small: never fetch template/media, names, phone numbers or tokens.
export async function recentSendReport(client){
 const {rows}=await client.query(`SELECT a.id,a.status,m.error_code AS "metaErrorCode"
 FROM (SELECT id,owner_user_id,status FROM automations ORDER BY created_at DESC,id DESC LIMIT 200) a
 LEFT JOIN LATERAL (SELECT error_code FROM messages WHERE automation_id=a.id AND owner_user_id=a.owner_user_id ORDER BY id DESC LIMIT 1) m ON true
 ORDER BY a.id DESC`);
 const statuses={},errors={};
 for(const r of rows){statuses[r.status]=(statuses[r.status]||0)+1;if(r.metaErrorCode)errors[r.metaErrorCode]=(errors[r.metaErrorCode]||0)+1;}
 return {scope:'latest 200 scheduled/send-now recipient records',total:rows.length,statuses,metaErrors:errors,failedRecords:rows.filter(r=>r.status==='FAILED')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{const state=await loadConfiguration(process.cwd());const client=pgClient(state.target);await client.connect();try{console.log(JSON.stringify(await recentSendReport(client),null,2));}finally{await client.end();}}
 catch{console.error('Could not read the send report. Check your saved database configuration and Supabase availability. No messages were sent or changed.');process.exitCode=1;}
}
