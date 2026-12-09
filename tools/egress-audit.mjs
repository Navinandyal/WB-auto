import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadConfiguration} from './deploy-config.mjs';
import {pgClient} from './database-transfer.mjs';
/** Aggregate lengths inside PostgreSQL: transfer counts, never the media itself. */
export async function egressAudit(client){
 const {rows}=await client.query(`SELECT 'template_components' AS source,COUNT(*)::int AS records,COALESCE(SUM(octet_length(components::text)),0)::text AS stored_bytes,COALESCE(MAX(octet_length(components::text)),0)::int AS largest_record_bytes FROM message_templates
 UNION ALL SELECT 'contact_avatars',COUNT(*)::int,COALESCE(SUM(octet_length(avatar_data)),0)::text,COALESCE(MAX(octet_length(avatar_data)),0)::int FROM contacts WHERE avatar_data IS NOT NULL
 UNION ALL SELECT 'business_logos',COUNT(*)::int,COALESCE(SUM(octet_length(business_logo_data)),0)::text,COALESCE(MAX(octet_length(business_logo_data)),0)::int FROM users WHERE business_logo_data IS NOT NULL
 UNION ALL SELECT 'saved_message_media',COUNT(*)::int,COALESCE(SUM(octet_length(data_base64)),0)::text,COALESCE(MAX(octet_length(data_base64)),0)::int FROM message_media`);
 return {meaning:'Stored payload sizes, not billed egress. Multiply actual returned bytes by observed request counts to estimate traffic; use Supabase usage for the billed total.',sources:rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{const s=await loadConfiguration(process.cwd());const c=pgClient(s.target);await c.connect();try{console.log(JSON.stringify(await egressAudit(c),null,2));}finally{await c.end();}}
 catch{console.error('Audit could not connect to the saved database. Nothing was changed; no media was downloaded.');process.exitCode=1;}
}
