import {brotliCompress,gzip,constants} from 'node:zlib';
import type {RequestHandler} from 'express';
export function compression():RequestHandler{return(req,res,next)=>{
 if(req.method==='HEAD'||!['GET','POST'].includes(req.method)||/\/auth\/|\/pay\/|webhooks/.test(req.path))return next();
 const accepted=String(req.headers['accept-encoding']||'');
 const quality=(name:string)=>{
  const item=accepted.split(',').map(x=>x.trim()).find(x=>x.split(';')[0]===name);
  if(!item)return 0;const q=item.match(/;\s*q=([\d.]+)/);return q?Math.max(0,Math.min(1,Number(q[1]))):1;
 };
 const br=quality('br'),gz=quality('gzip');const encoding=br>=gz&&br>0?'br':gz>0?'gzip':null;
 if(!encoding)return next();
 res.vary('Accept-Encoding');const send=res.send.bind(res);
 res.send=((body:any)=>{
  if(res.getHeader('Content-Encoding')||res.statusCode===204||res.statusCode===304||typeof body!=='string'||Buffer.byteLength(body)<1024||Buffer.byteLength(body)>2*1024*1024||!/(json|text|javascript|svg)/.test(String(res.getHeader('Content-Type')||''))||String(res.getHeader('Cache-Control')||'').includes('no-transform'))return send(body);
  const done=(error:Error|null,result:Buffer)=>{if(res.destroyed||res.writableEnded)return;if(error)return send(body);res.removeHeader('Content-Length');res.removeHeader('ETag');res.setHeader('Content-Encoding',encoding);send(result);};
  if(encoding==='br')brotliCompress(Buffer.from(body),{params:{[constants.BROTLI_PARAM_QUALITY]:4}},done);else gzip(Buffer.from(body),done);
  return res;
 }) as typeof res.send;next();
};}

export function compressedAssets(root:string):RequestHandler{return async(req,res,next)=>{
 if(!['GET','HEAD'].includes(req.method)||!/^\/assets\/[A-Za-z0-9._-]+\.(js|css|svg)$/.test(req.path))return next();
 const encodings=String(req.headers['accept-encoding']||'').split(',').map(value=>value.trim());
 const allows=(name:string)=>encodings.some(value=>value.split(';')[0]===name&&!/;\s*q=0(?:\.0*)?$/.test(value));
 const encoding=allows('br')?'br':allows('gzip')?'gzip':null;
 if(!encoding)return next();
 const path=await import('node:path'),{stat}=await import('node:fs/promises');
 const file=path.join(root,req.path+'.'+(encoding==='br'?'br':'gz'));
 try{await stat(file);}catch{return next();}
 res.vary('Accept-Encoding');res.type(req.path.endsWith('.js')?'application/javascript':req.path.endsWith('.css')?'text/css':'image/svg+xml');
 res.setHeader('Content-Encoding',encoding);res.setHeader('Cache-Control','public, max-age=31536000, immutable');
 res.sendFile(file,error=>{if(error)next(error);});
};}
