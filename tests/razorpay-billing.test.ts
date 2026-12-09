import {paymentSettings} from '../src/server/payment-configuration.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import express from 'express';
import {Script} from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {createRazorpayBilling,validPaymentSignature} from '../src/server/razorpay-billing.ts';
import {registerPaymentRoutes} from '../src/server/payment-routes.ts';
import {getPackageAccessSummary} from '../src/server/subscriptions.ts';

const env:any={RAZORPAY_KEY_ID:'rzp_test_fixture',RAZORPAY_KEY_SECRET:'fixture_secret_123456789',RAZORPAY_WEBHOOK_SECRET:'fixture_webhook_123456789',PUBLIC_BASE_URL:'http://localhost',NODE_ENV:'test'};
const sign=(text:string,secret=env.RAZORPAY_KEY_SECRET)=>createHmac('sha256',secret).update(text).digest('hex');
async function fixture(){
 const db=new PGlite();
 const source=await readFile(new URL('../src/db/index.ts',import.meta.url),'utf8');await db.exec(source.match(/await client.query\(`([\s\S]*?)`\);/)![1]);
 await db.exec(`INSERT INTO users(id,uid,email,name,role,is_active,approval_status) VALUES
 (1,'pay1','pay1@test.invalid','Owner One','business_user',TRUE,'ACTIVE'),(2,'pay2','pay2@test.invalid','Owner Two','business_user',TRUE,'ACTIVE');
 INSERT INTO subscription_packages(id,name,package_type,price_paise,duration_months,message_limit,contact_limit,automation_limit) VALUES
 (1,'Monthly','BASE',50000,1,1000,100,200),(2,'Credits','MESSAGE_ADDON',10000,1,500,0,0),(3,'Other','BASE',80000,1,3000,300,400);`);
 let queue=Promise.resolve();
 const adapter:any={query:(sql:string,params:any[])=>db.query(sql,params),connect:async()=>{
   let unlock!:()=>void;const next=new Promise<void>(resolve=>unlock=resolve);const previous=queue;queue=next;await previous;
   return {query:(sql:string,params:any[])=>db.query(sql,params),release:unlock};
 }};
 const objects=new Map<string,any>();let sequence=0,creationCalls=0,failCreation=false;
 const calls:string[]=[];
 const gateway=async(path:string,method='GET',body?:any):Promise<any>=>{
   calls.push(method+' '+path);
   if(method==='POST'&&['orders','plans','subscriptions'].includes(path)){
     creationCalls++;if(failCreation)throw new Error('fixture interrupted request');
     const id=(path==='orders'?'order':path==='plans'?'plan':'sub')+'_'+(++sequence);
     const object={...body,id,status:path==='orders'?'created':path==='subscriptions'?'created':undefined};
     objects.set(path+'/'+id,object);return structuredClone(object);
   }
   if(path.startsWith('invoices?')){
     const query=new URLSearchParams(path.split('?')[1]);
     return {items:[...objects.values()].filter(o=>o.entity==='invoice'&&o.subscription_id===query.get('subscription_id')).slice(Number(query.get('skip')||0),Number(query.get('skip')||0)+100)};
   }
   if(path.endsWith('/cancel')){const remote=objects.get(path.slice(0,-7));remote.status='cancelled';return structuredClone(remote);}
   if(path.endsWith('/payments'))return {items:[...objects.values()].filter(o=>o.entity==='payment'&&o.order_id===path.split('/')[1])};
   const object=objects.get(path);if(!object)throw new Error('Unknown provider fixture '+path);return structuredClone(object);
 };
 const service=createRazorpayBilling(adapter,gateway,env);
 async function checkout(kind='ONCE',request='checkout_fixture_001',owner=1,pkg=1){const created=await service.create(owner,pkg,kind,request,kind==='AUTOPAY');return {created,row:await service.owned(created.checkoutId,owner)};}
 function capture(row:any,id='pay_fixture'){
   const payment:any={id,entity:'payment',status:'captured',amount:row.snapshot.pricePaise,currency:'INR',order_id:row.order_id,amount_refunded:0,created_at:Math.floor(Date.now()/1000)};
   objects.set('payments/'+id,payment);
   if(row.order_id)Object.assign(objects.get('orders/'+row.order_id),{status:'paid',amount_paid:payment.amount});
   return payment;
 }
 async function event(event:string,payload:any,id='evt_fixture'){
   const raw=Buffer.from(JSON.stringify({event,payload}));return service.webhook(raw,sign(raw.toString(),env.RAZORPAY_WEBHOOK_SECRET),id);
 }
 function charge(row:any,id:string,start:number,end:number){
   const sub=objects.get('subscriptions/'+row.subscription_id);Object.assign(sub,{status:'active',current_start:start,current_end:end});
   const payment=capture(row,id);Object.assign(payment,{order_id:'order_'+id.slice(4),invoice_id:'inv_'+id.slice(4),created_at:Math.max(start,Math.floor(Date.now()/1000))});
   objects.set('invoices/'+payment.invoice_id,{entity:'invoice',id:payment.invoice_id,subscription_id:row.subscription_id,order_id:payment.order_id,
     payment_id:payment.id,status:'paid',amount_paid:payment.amount,currency:'INR',billing_start:start,billing_end:end});
   return {sub:structuredClone(sub),payment};
 }
 return {db,adapter,objects,service,gateway,checkout,capture,event,charge,calls,get creationCalls(){return creationCalls;},fail:()=>failCreation=true};
}

test('one-time captured payments activate once, freeze quota/price and do not need admin approval',async()=>{
 const f=await fixture();try{
  const {row}=await f.checkout();const payment=f.capture(row);
  await f.db.exec("UPDATE subscription_packages SET price_paise=90000,message_limit=9999,contact_limit=9999 WHERE id=1");
  const body={razorpay_payment_id:payment.id,razorpay_order_id:row.order_id,razorpay_signature:sign(row.order_id+'|'+payment.id)};
  const results=await Promise.all([f.service.verify(row,body),f.service.verify(row,body)]);
  assert.equal(results.filter(r=>r.activated).length,1);
  assert.equal((await f.db.query('SELECT * FROM user_subscriptions')).rows.length,1);
  const access=await getPackageAccessSummary(1,drizzle(f.db) as any);
  assert.equal(access.active,true);assert.equal(access.messageLimit,1000);assert.equal(access.contactLimit,100);assert.equal(access.activeBase.pricePaise,50000);
  assert.equal((await f.service.status(1,row.id)).payments[0].status,'CAPTURED');
  await assert.rejects(f.service.owned(row.id,2),/not found/);
 }finally{await f.db.close();}
});

test('forgery, wrong amount, wrong order and uncaptured payments never grant access',async()=>{
 const f=await fixture();try{
  const {row}=await f.checkout();const p=f.capture(row);
  await assert.rejects(f.service.verify(row,{razorpay_payment_id:p.id,razorpay_order_id:row.order_id,razorpay_signature:'0'.repeat(64)}),/verification failed/);
  p.amount=1;await assert.rejects(f.service.applyPayment(row,p.id),/amount/);p.amount=row.snapshot.pricePaise;
  p.order_id='order_other';await assert.rejects(f.service.applyPayment(row,p.id),/another order/);p.order_id=row.order_id;p.status='authorized';
  assert.equal((await f.service.applyPayment(row,p.id)).activated,false);
  assert.equal((await f.db.query('SELECT * FROM user_subscriptions')).rows.length,0);
  assert.equal(validPaymentSignature('test','bad',env.RAZORPAY_KEY_SECRET),false);
 }finally{await f.db.close();}
});

test('same requests reuse one order; uncertain creation blocks replacement and is recoverable only with matching provider notes',async()=>{
 const f=await fixture();try{
  const a=await f.checkout();const b=await f.checkout('ONCE','another_request_002');
  assert.equal(a.row.id,b.row.id);assert.equal(f.creationCalls,1);
  await assert.rejects(f.service.create(1,3,'ONCE','different_package_003',false),/existing checkout/);
  await f.service.cancel(1,a.row.id);
  f.fail();await assert.rejects(f.checkout('ONCE','uncertain_request_004'),/Do not pay again/);
  await assert.rejects(f.checkout('ONCE','replacement_request_005'),/reconciliation/);
  const uncertain=(await f.db.query<any>("SELECT * FROM billing_checkouts WHERE status='UNCERTAIN'")).rows[0];
  f.objects.set('orders/order_recover',{id:'order_recover',amount:50000,currency:'INR',status:'created',notes:{greetsync_checkout:'wrong'}});
  await assert.rejects(f.service.recover(1,uncertain.id,'order_recover'),/another checkout/);
  f.objects.get('orders/order_recover').notes.greetsync_checkout=uncertain.id;
  assert.equal((await f.service.recover(1,uncertain.id,'order_recover')).status,'READY');
 }finally{await f.db.close();}
});

test('AutoPay requires opt-in; mandate authentication does not activate, recurring charge does, and duplicate webhooks do not extend twice',async()=>{
 const f=await fixture();try{
  await assert.rejects(f.service.create(1,1,'AUTOPAY','no_consent_001',false),/approve/);
  await assert.rejects(f.service.create(1,2,'AUTOPAY','addon_autopay_001',true),/base packages/);
  const {row}=await f.checkout('AUTOPAY');
  const remote=f.objects.get('subscriptions/'+row.subscription_id);remote.status='authenticated';
  const auth=f.capture(row,'pay_auth');auth.amount=100;
  const result=await f.service.verify(row,{razorpay_payment_id:auth.id,razorpay_subscription_id:row.subscription_id,razorpay_signature:sign(auth.id+'|'+row.subscription_id)});
  assert.equal(result.status,'AUTHENTICATED');assert.equal((await f.db.query('SELECT * FROM user_subscriptions')).rows.length,0);
  const now=Math.floor(Date.now()/1000);const charge=f.charge(row,'pay_cycleone',now,now+30*86400);
  await f.event('subscription.charged',{subscription:{entity:charge.sub},payment:{entity:charge.payment}},'evt_cycleone');
  assert.equal((await f.db.query('SELECT * FROM user_subscriptions')).rows.length,1);
  assert.deepEqual(await f.event('subscription.charged',{subscription:{entity:charge.sub},payment:{entity:charge.payment}},'evt_cycleone'),{duplicate:true});
  await f.event('payment.captured',{payment:{entity:charge.payment},subscription:{entity:charge.sub}},'evt_captureduplicate');
  assert.equal((await f.db.query('SELECT * FROM user_subscriptions')).rows.length,1);
  await assert.rejects(f.checkout('AUTOPAY','second_mandate_001'),/already configured/);
  await f.service.cancel(1,row.id);
  assert.equal((await f.service.status(1,row.id)).status,'CANCELLED');
  assert.equal((await f.db.query<any>('SELECT status FROM user_subscriptions')).rows[0].status,'ACTIVE');
  await f.event('subscription.activated',{subscription:{entity:charge.sub}},'evt_stale_active');
  assert.equal((await f.service.status(1,row.id)).status,'CANCELLED');
 }finally{await f.db.close();}
});

test('renewals use invoice periods, preserve paid access and do not turn expired late events into new access',async()=>{
 const f=await fixture();try{
  const {row}=await f.checkout('AUTOPAY');const now=Math.floor(Date.now()/1000);
  const current=f.charge(row,'pay_newcycle',now-60,now+30*86400);
  await f.event('subscription.charged',{subscription:{entity:current.sub},payment:{entity:current.payment}},'evt_newcycle');
  const older=f.charge(row,'pay_oldcycle',now-30*86400,now-60);older.payment.created_at=now-30*86400;
  await f.event('subscription.charged',{subscription:{entity:older.sub},payment:{entity:older.payment}},'evt_oldcycle');
  const rows=(await f.db.query<any>("SELECT status,starts_at AT TIME ZONE 'UTC' AS starts_at,ends_at AT TIME ZONE 'UTC' AS ends_at FROM user_subscriptions ORDER BY ends_at")).rows;
  assert.equal(rows.length,2);assert.equal(rows[0].status,'EXPIRED');assert.equal(rows[1].status,'ACTIVE');
  assert.equal(+new Date(rows[1].ends_at),(now+30*86400)*1000);
 }finally{await f.db.close();}
});

test('AutoPay can coexist with one-time message add-ons; full refund revokes only its own paid grant',async()=>{
 const f=await fixture();try{
  const {row}=await f.checkout('AUTOPAY');const now=Math.floor(Date.now()/1000),charge=f.charge(row,'pay_base',now,now+30*86400);
  await f.event('subscription.charged',{subscription:{entity:charge.sub},payment:{entity:charge.payment}},'evt_base');
  const addon=await f.checkout('ONCE','addon_once_001',1,2),p=f.capture(addon.row,'pay_addon');
  await f.service.applyPayment(addon.row,p.id);
  assert.equal((await f.db.query('SELECT * FROM user_subscriptions')).rows.length,2);
  p.amount_refunded=1000;
  assert.equal((await f.service.applyPayment(addon.row,p.id)).status,'PARTIAL_REFUND');
  assert.equal((await f.db.query<any>('SELECT status FROM user_subscriptions WHERE package_id=2')).rows[0].status,'ACTIVE');
  p.amount_refunded=p.amount;p.status='refunded';
  await f.event('refund.processed',{refund:{entity:{payment_id:p.id}}},'evt_refund');
  assert.equal((await f.db.query<any>('SELECT status FROM user_subscriptions WHERE package_id=1')).rows[0].status,'ACTIVE');
  assert.equal((await f.db.query<any>('SELECT status FROM user_subscriptions WHERE package_id=2')).rows[0].status,'CANCELLED');
  assert.equal((await f.service.applyPayment(addon.row,p.id)).status,'REFUNDED');
 }finally{await f.db.close();}
});

test('existing base AutoPay starts at paid expiry, one-time renewals extend rather than discard unused days',async()=>{
 const f=await fixture();try{
  const first=await f.checkout();const p=f.capture(first.row,'pay_first');await f.service.applyPayment(first.row,p.id);
  const end=(await f.db.query<any>("SELECT ends_at AT TIME ZONE 'UTC' AS ends_at FROM user_subscriptions")).rows[0].ends_at;
  const second=await f.checkout('ONCE','renew_once_002');const secondPay=f.capture(second.row,'pay_second');const renewed:any=await f.service.applyPayment(second.row,secondPay.id);
  assert.equal(+renewed.startsAt,+new Date(end));
  const addon=await f.checkout('ONCE','renew_addon_003',1,2);await f.service.cancel(1,addon.row.id);
  const auto=await f.checkout('AUTOPAY','renew_auto_003');
  assert.equal(f.objects.get('subscriptions/'+auto.row.subscription_id).start_at,Math.ceil(+new Date(renewed.endsAt)/1000));
 }finally{await f.db.close();}
});

test('webhooks reject invalid signatures; owner history is scoped and cursor pages are stable',async()=>{
 const f=await fixture();try{
  await assert.rejects(f.service.webhook(Buffer.from('{}'),'0'.repeat(64),'evt_invalid'),/signature/);
  const {row}=await f.checkout();
  assert.equal((await f.service.history(2)).items.length,0);
  const history=await f.service.history(1);assert.equal(history.items.length,1);assert.equal(history.items[0].id,row.id);
  assert.equal(JSON.stringify(history).includes(env.RAZORPAY_KEY_SECRET),false);
  await assert.rejects(f.service.history(1,'bad cursor'),/cursor/);
 }finally{await f.db.close();}
});

test('HTTP checkout verifies signatures server-side, does not leak secrets, and protects owner/admin APIs',async()=>{
 const f=await fixture();let server:any;
 try{
  const app=express();app.use(express.json({verify:(req:any,_res,buffer)=>req.rawBody=buffer}));
  const auth=(req:any,res:any,next:any)=>{if(!req.headers.authorization)return res.status(401).json({error:'Sign in'});req.user={id:Number(req.headers.authorization),role:req.headers['x-role']||'business_user'};next();};
  const admin=(req:any,res:any,next:any)=>req.user.role==='admin'?next():res.sendStatus(403);
  const config={...env};registerPaymentRoutes(app,f.adapter,auth,admin,config,f.gateway);
  server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const origin='http://127.0.0.1:'+server.address().port;config.PUBLIC_BASE_URL=origin;
  assert.equal((await fetch(origin+'/api/billing/payments')).status,401);
  assert.equal((await fetch(origin+'/api/admin/payments',{headers:{Authorization:'1'}})).status,403);
  assert.equal((await fetch(origin+'/api/admin/payment-configuration',{headers:{Authorization:'1'}})).status,403);
  const setup=await fetch(origin+'/api/admin/payment-configuration',{headers:{Authorization:'1','x-role':'admin'}});assert.equal(setup.status,200);
  const setupText=await setup.text();assert.ok(!setupText.includes(env.RAZORPAY_KEY_SECRET));assert.ok(!setupText.includes(env.RAZORPAY_WEBHOOK_SECRET));
  const response=await fetch(origin+'/api/billing/checkout',{method:'POST',headers:{Authorization:'1','Content-Type':'application/json'},body:JSON.stringify({packageId:1,kind:'ONCE',requestId:'http_checkout_001',amount:1})});
  assert.equal(response.status,200);const created:any=await response.json();
  assert.equal(created.amountPaise,50000);assert.ok(created.checkoutUrl.startsWith(origin+'/pay/'));
  const page=await fetch(created.checkoutUrl);assert.equal(page.headers.get('x-frame-options'),'DENY');
  const html=await page.text();assert.ok(html.includes('checkout.razorpay.com'));assert.ok(!html.includes(env.RAZORPAY_KEY_SECRET));
  const inline=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)![1];new Script(inline);
  const row=await f.service.owned(created.checkoutId,1),payment=f.capture(row,'pay_http');
  const verified=await fetch(created.checkoutUrl+'/verify',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({razorpay_payment_id:payment.id,razorpay_order_id:row.order_id,razorpay_signature:sign(row.order_id+'|'+payment.id)})});
  assert.equal(verified.status,200);assert.equal((await verified.json() as any).activated,true);
  assert.equal((await fetch(origin+'/api/billing/checkouts/'+row.id,{headers:{Authorization:'2'}})).status,404);
 }finally{if(server)await new Promise<void>(resolve=>server.close(resolve));await f.db.close();}
});


test('account closure confirms mandate cancellation before disabling access and paid grants survive deactivation',async()=>{
 const f=await fixture();try{
  const {row}=await f.checkout('AUTOPAY');const now=Math.floor(Date.now()/1000),charge=f.charge(row,'pay_closure',now,now+30*86400);
  await f.event('subscription.charged',{subscription:{entity:charge.sub},payment:{entity:charge.payment}},'evt_closure');
  await f.service.closeAccount(1,async c=>{await c.query("UPDATE users SET is_active=FALSE,approval_status='DEACTIVATED' WHERE id=1");});
  assert.equal(f.objects.get('subscriptions/'+row.subscription_id).status,'cancelled');
  assert.equal((await f.service.owned(row.id,1)).status,'CANCELLED');
  assert.equal((await f.db.query<any>('SELECT status FROM user_subscriptions')).rows[0].status,'ACTIVE');
  await assert.rejects(f.checkout('ONCE','closed_account_002'),/active business/);
  await f.db.query('DELETE FROM users WHERE id=1');
  assert.equal((await f.db.query('SELECT * FROM billing_payments')).rows.length,0);
 }finally{await f.db.close();}
});

test('uncertain AutoPay creation blocks account closure until support reconciles the provider reference',async()=>{
 const f=await fixture();try{
  f.fail();await assert.rejects(f.checkout('AUTOPAY'),/could not be confirmed/i);
  await assert.rejects(f.service.closeAccount(1,async()=>assert.fail('Must not disable before cancellation')),/uncertain/);
  assert.equal((await f.db.query<any>('SELECT is_active FROM users WHERE id=1')).rows[0].is_active,true);
 }finally{await f.db.close();}
});


test('admin merchant settings encrypt secrets, survive restart, retain unchanged secrets and cache reads',async()=>{
 const f=await fixture();try{
  let checks=0,reads=0;
  const tracked={...f.adapter,query:(sql:string,args:any[])=>{if(sql.startsWith('SELECT * FROM billing_gateway_settings'))reads++;return f.adapter.query(sql,args);}};
  const settings=paymentSettings(tracked,{PUBLIC_BASE_URL:'https://payments.example.test'},async candidate=>{checks++;assert.equal(candidate.RAZORPAY_KEY_ID,'rzp_test_setup');});
  await settings.refresh();assert.equal(settings.summary().configured,false);
  const body={keyId:'rzp_test_setup',keySecret:'fixture_setup_secret_123456',webhookSecret:'fixture_setup_webhook_123456',cycles:12};
  const result=await settings.save(body);assert.equal(result.configured,true);assert.equal(checks,1);assert.equal(result.source,'admin');
  assert.ok(!JSON.stringify(result).includes(body.keySecret));assert.ok(!JSON.stringify(result).includes(body.webhookSecret));
  const row:any=(await f.db.query('SELECT * FROM billing_gateway_settings')).rows[0];
  assert.match(row.key_secret_encrypted,/^enc:v1:/);assert.match(row.webhook_secret_encrypted,/^enc:v1:/);assert.ok(!row.key_secret_encrypted.includes(body.keySecret));
  const before=reads;await settings.refresh();await settings.refresh();assert.equal(reads,before);
  const restarted=paymentSettings(f.adapter,{});await restarted.refresh();assert.equal(restarted.active.RAZORPAY_KEY_SECRET,body.keySecret);
  await settings.save({keyId:body.keyId,cycles:6});assert.equal(settings.active.RAZORPAY_KEY_SECRET,body.keySecret);assert.equal(settings.summary().cycles,6);
 }finally{await f.db.close();}
});

test('invalid provider keys never replace configuration and an active mandate prevents account changes',async()=>{
 const f=await fixture();try{
  const failing=paymentSettings(f.adapter,env,async()=>{throw new Error('fixture provider rejection');});
  await assert.rejects(failing.save({keyId:'rzp_test_other',keySecret:'fixture_setup_secret_123456',webhookSecret:'fixture_setup_webhook_123456',cycles:12}),/could not verify/);
  assert.equal((await f.db.query('SELECT * FROM billing_gateway_settings')).rows.length,0);
  await f.checkout('AUTOPAY');const verified=paymentSettings(f.adapter,env,async()=>{});
  await assert.rejects(verified.save({keyId:'rzp_live_other',keySecret:'fixture_setup_secret_123456',webhookSecret:'fixture_setup_webhook_123456',cycles:12}),/Finish or cancel/);
  assert.equal((await f.db.query('SELECT * FROM billing_gateway_settings')).rows.length,0);
 }finally{await f.db.close();}
});
