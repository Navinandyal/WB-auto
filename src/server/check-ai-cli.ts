import 'dotenv/config';
import {checkAiConfiguration} from './ai-template.ts';
// Read-only provider metadata check. Never print keys or raw provider messages.
try {
  const result=await checkAiConfiguration();
  console.log(JSON.stringify({ok:true,model:result.model,message:result.message},null,2));
} catch(error:any) {
  console.error(JSON.stringify({ok:false,code:error?.code||'AI_UNAVAILABLE',message:error?.message||'AI availability check failed.'},null,2));
  process.exitCode=1;
}
