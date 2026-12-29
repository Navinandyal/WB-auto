import {createClient} from 'redis';
import {createHash,randomUUID} from 'node:crypto';
import {trace} from '@opentelemetry/api';
import type {RequestHandler} from 'express';

export function logEvent(event:string,details:Record<string,unknown>={}){
 const safe:Record<string,unknown>={time:new Date().toISOString(),level:event.endsWith('failed')||event.endsWith('.error')?'error':event.endsWith('.warn')?'warn':'info',event};
 // Explicit allowlist: no bodies, credentials, raw URLs, phone numbers or email.
 for(const key of ['reference','method','route','status','durationMs','code','count','component','traceId'])if(details[key]!==undefined)safe[key]=details[key];
 process.stdout.write(JSON.stringify(safe)+'\n');
}
let redis:ReturnType<typeof createClient>|undefined;
let connecting=false,nextConnect=0;
export function sharedRedis(){
 if(!process.env.REDIS_URL)return null;
 if(!redis){redis=createClient({url:process.env.REDIS_URL,disableOfflineQueue:true,commandsQueueMaxLength:1000,commandOptions:{timeout:1500,rejectInFlight:true},socket:{connectTimeout:1500,reconnectStrategy:false}});redis.on('error',()=>{nextConnect=Date.now()+30000;logEvent('redis.failed',{component:'shared-cache'});});}
 if(!redis.isReady&&!connecting&&Date.now()>=nextConnect){connecting=true;redis.connect().catch(()=>{nextConnect=Date.now()+30000;}).finally(()=>{connecting=false;});}
 return redis.isReady?redis:null;
}
export async function closeSharedRedis(){if(redis?.isOpen)await redis.close();}
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export async function redisCommand<T>(task:Promise<T>):Promise<T>{
 let timer:ReturnType<typeof setTimeout>;
 try{return await Promise.race([task,new Promise<never>((_r,reject)=>{timer=setTimeout(()=>reject(Error('Redis command timed out.')),1500);})]);}finally{clearTimeout(timer!);}
}
const cachePaths=new Set(['/api/dashboard/stats','/api/admin/overview','/api/admin/reports','/api/contact-groups','/api/automation-summary']);
export function sharedCache(redisFactory:()=>any=sharedRedis):RequestHandler{
 return async(req:any,res,next)=>{
  const client=redisFactory();
  if(!client||!req.user||req.method!=='GET'||!cachePaths.has(req.path))return next();
  try{
   const epoch=await redisCommand(client.get('greetsync:cache:epoch'))||'0';
   const key=`greetsync:cache:${epoch}:${req.user.role}:${req.user.id}:${digest(req.originalUrl)}`;
   const saved=await redisCommand(client.get(key));
   if(saved){res.set({'Cache-Control':'private, no-store','X-GreetSync-Cache':'hit'});return res.json(JSON.parse(String(saved)));}
   const send=res.json.bind(res);res.json=(body:any)=>{
    if(res.statusCode===200){const value=JSON.stringify(body);if(Buffer.byteLength(value)<=262144)void redisCommand(client.set(key,value,{EX:10})).catch(()=>{});}
    return send(body);
   };res.setHeader('X-GreetSync-Cache','miss');next();
  }catch{next();} // Cache failure must never grant access or fail a DB read.
 };
}
export const invalidateSharedCache:RequestHandler=(req:any,res,next)=>{
 res.once('finish',()=>{if(!['GET','HEAD','OPTIONS'].includes(req.method)&&res.statusCode<400){const r=sharedRedis();if(r)void redisCommand(r.incr('greetsync:cache:epoch')).catch(()=>{});}});next();
};
const windows=new Map<string,{count:number,until:number}>();
export function rateLimit({limit=120,seconds=60,key=(req:any)=>req.ip}:{limit?:number;seconds?:number;key?:(req:any)=>string}={}):RequestHandler{
 return async(req:any,res,next)=>{
  const now=Date.now(),bucket=Math.floor(now/(seconds*1000));const id='greetsync:rate:'+digest(`${key(req)}:${bucket}`);
  let count=0;
  const r=sharedRedis();
  try{
   if(r)count=Number(await redisCommand(r.eval("local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]);end;return n",{keys:[id],arguments:[String(seconds+1)]})));
   else{
    if(process.env.REDIS_URL&&Number(process.env.API_REPLICAS||1)>1)return res.status(503).json({code:'SHARED_LIMITER_UNAVAILABLE',error:'Sign-in protection is temporarily unavailable. Try again later.'});
    if(windows.size>10000)for(const [key,row]of windows)if(row.until<now)windows.delete(key);
    if(windows.size>15000)return res.status(503).json({error:'Please try again later.'});
    const row=windows.get(id)||{count:0,until:(bucket+1)*seconds*1000};count=++row.count;windows.set(id,row);
   }
  }catch{return res.status(503).json({code:'SHARED_LIMITER_UNAVAILABLE',error:'Sign-in protection is temporarily unavailable. Try again later.'});}
  if(count>limit){res.setHeader('Retry-After',Math.max(1,Math.ceil(((bucket+1)*seconds*1000-now)/1000)));return res.status(429).json({code:'AUTH_RATE_LIMITED',error:'Too many sign-in attempts. Please try again later.'});}
  next();
 };
}
export class CircuitBreaker{
 private failures=0;private until=0;private probing=false;
 constructor(private threshold=5,private cooldownMs=30000,private now=()=>Date.now()){}
 async run<T>(task:()=>Promise<T>):Promise<T>{
  const halfOpen=this.until!==0;
  if(this.until>this.now()||halfOpen&&this.probing)throw Object.assign(new Error('Dependency circuit is open.'),{code:'CIRCUIT_OPEN',status:503});
  if(halfOpen)this.probing=true;
  try{const value=await task();this.failures=0;this.until=0;return value;}
  catch(error){if(++this.failures>=this.threshold)this.until=this.now()+this.cooldownMs;throw error;}
  finally{this.probing=false;}
 }
}
const circuits=new Map<string,CircuitBreaker>();
export async function dependencyFetch(input:any,init:RequestInit={}){
 const url=new URL(typeof input==='string'?input:input.url||String(input));
 let circuit=circuits.get(url.origin);if(!circuit){if(circuits.size>50)circuits.clear();circuits.set(url.origin,circuit=new CircuitBreaker());}
 try{return await circuit.run(async()=>trace.getTracer('greetsync').startActiveSpan('upstream.request',async span=>{
  span.setAttribute('server.address',url.hostname);
  try{
  const timeout=AbortSignal.timeout(25000);const signal=init.signal?AbortSignal.any([init.signal,timeout]):timeout;
  const response=await globalThis.fetch(input,{...init,signal});
  if(response.status>=500){throw Object.assign(new Error('Dependency temporarily unavailable.'),{code:'UPSTREAM_UNAVAILABLE',providerResponse:response});}
  span.setAttribute('http.response.status_code',response.status);return response;
  }finally{span.end();}
 }));}catch(error:any){if(error.providerResponse)return error.providerResponse as Response;throw error;} // Preserve explicit provider HTTP errors for existing callers; never replay here.
}
export const reference=()=>randomUUID();
