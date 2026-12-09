import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createApiCors} from '../src/server/api-cors.ts';
test('Flutter web login/reset preflights finish before auth; bearer requests retain CORS headers on errors',async()=>{
 const app=express();let requests=0;
 app.use('/api',createApiCors({PUBLIC_BASE_URL:'https://api.fixture.invalid'}));
 app.use(express.json());app.use('/api',(_req,_res,next)=>{requests++;next();});
 app.post('/api/auth/login',(_req,res)=>res.status(401).json({error:'Invalid credentials'}));
 app.post('/api/auth/forgot-password/request',(_req,res)=>res.status(503).json({code:'RESET_DELIVERY_NOT_CONFIGURED'}));
 const server=app.listen(0);await new Promise<void>(resolve=>server.once('listening',resolve));const url=`http://127.0.0.1:${(server.address() as any).port}`;
 try{
  for(const origin of ['http://localhost:8080','http://127.0.0.1:38419','http://[::1]:8080','https://api.fixture.invalid']){
   for(const path of ['/api/auth/login','/api/auth/forgot-password/request']){
    const r=await fetch(url+path,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Content-Type, Authorization'}});
    assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),origin);assert.equal(r.headers.get('access-control-allow-credentials'),null);assert.match(r.headers.get('vary')||'',/Origin/);
   }
  }assert.equal(requests,0);
  for(const path of ['/api/auth/login','/api/auth/forgot-password/request']){
   const r=await fetch(url+path,{method:'POST',headers:{Origin:'http://localhost:8080','Content-Type':'application/json'},body:'{}'});
   assert.equal(r.headers.get('access-control-allow-origin'),'http://localhost:8080');assert.ok([401,503].includes(r.status));assert.ok(await r.json());
  }
  const native=await fetch(url+'/api/auth/login',{method:'POST'});assert.equal(native.status,401);
  for(const origin of ['null','https://evil.invalid','http://localhost.evil.invalid','http://127.0.0.1.evil.invalid']){
   const r=await fetch(url+'/api/auth/login',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST'}});assert.equal(r.status,403);assert.equal(r.headers.get('access-control-allow-origin'),null);
  }
  const unsupported=await fetch(url+'/api/auth/login',{method:'OPTIONS',headers:{Origin:'http://localhost:8080','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'X-Untrusted'}});assert.equal(unsupported.status,403);
 }finally{await new Promise<void>(r=>server.close(()=>r()));}
});
test('explicit web origins are exact; loopback access can be disabled',()=>{
 const cors=createApiCors({CORS_ALLOWED_ORIGINS:'https://web.fixture.invalid',ALLOW_LOCAL_WEB:'false'});let status=200,next=false,headers:any={};
 const res:any={vary(){},setHeader(k:string,v:string){headers[k]=v;},status(n:number){status=n;return this;},json(){return this;}};
 cors({headers:{origin:'https://web.fixture.invalid'},method:'POST'} as any,res,()=>{next=true;});assert.equal(next,true);
 next=false;cors({headers:{origin:'http://localhost:8080'},method:'POST'} as any,res,()=>{next=true;});assert.equal(status,403);assert.equal(next,false);
});
