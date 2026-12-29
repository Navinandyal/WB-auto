import {randomBytes,timingSafeEqual} from 'node:crypto';
import type {RequestHandler} from 'express';
const secure=()=>process.env.NODE_ENV==='production';
const name=(key:string)=>(secure()?'__Host-':'')+'greetsync_'+key;
export function readCookie(req:any,key:string){const entry=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name(key)+'='));try{return entry?decodeURIComponent(entry.slice(name(key).length+1)):'';}catch{return '';}}
export function sessionCookies(res:any,access:string,refresh:string,remember=true){
 const flags={secure:secure(),sameSite:'strict' as const,path:'/'};
 res.cookie(name('access'),access,{...flags,httpOnly:true,maxAge:900000});
 if(refresh)res.cookie(name('refresh'),refresh,{...flags,httpOnly:true,maxAge:(remember?30:1)*86400000});
 res.cookie(name('csrf'),randomBytes(24).toString('hex'),{...flags,httpOnly:false,maxAge:(remember?30:1)*86400000});
 res.setHeader('Cache-Control','no-store');
}
export function clearSessionCookies(res:any){for(const key of ['access','refresh','csrf'])res.clearCookie(name(key),{secure:secure(),httpOnly:key!=='csrf',sameSite:'strict',path:'/'});}
export const cookieAuthentication:RequestHandler=(req:any,res,next)=>{
 if(req.headers.authorization)return next();
 const access=readCookie(req,'access'),refresh=readCookie(req,'refresh');
 if(!access&&!refresh)return next();
 if(!['GET','HEAD','OPTIONS'].includes(req.method)){
  const cookie=readCookie(req,'csrf'),header=String(req.headers['x-csrf-token']||'');
  const a=Buffer.from(cookie),b=Buffer.from(header);
  if(!cookie||a.length!==b.length||!timingSafeEqual(a,b))return res.status(403).json({code:'CSRF_INVALID',error:'Refresh the page and try again.'});
 }
 if(access)req.headers.authorization='Bearer '+access;
 next();
};
