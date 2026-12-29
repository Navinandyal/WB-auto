import {dependencyFetch as fetch} from './platform/runtime.ts';
import {createHash,createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';

type Client={query:(sql:string,args?:any[])=>Promise<any>;release?:()=>void};
type Database=Client&{connect?:()=>Promise<Client>};
type Gateway=(path:string,method?:string,body?:any)=>Promise<any>;
const error=(message:string,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
export function validPaymentSignature(text:string,signature:unknown,secret:string){
  if(!secret||typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature))return false;
  return timingSafeEqual(Buffer.from(signature,'hex'),createHmac('sha256',secret).update(text).digest());
}
export function paymentConfiguration(env=process.env){
  const keyId=env.RAZORPAY_KEY_ID||'',secret=env.RAZORPAY_KEY_SECRET||'',webhook=env.RAZORPAY_WEBHOOK_SECRET||'';
  const configured=/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)&&secret.length>=12&&webhook.length>=16;
  return {configured,keyId,secret,webhook,mode:keyId.startsWith('rzp_live_')?'live':'test',
    cycles:Math.max(1,Math.min(120,Math.trunc(Number(env.RAZORPAY_AUTOPAY_CYCLES))||12))};
}
export function razorpayGateway(env=process.env):Gateway{
  return async(path,method='GET',body)=>{
    const config=paymentConfiguration(env);
    if(!config.configured)throw error('Payments are not configured. Contact GreetSync support.',503);
    // Exact provider origin, no provider-supplied next URLs and no automatic POST retries.
    const response=await fetch('https://api.razorpay.com/v1/'+path,{method,signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Basic '+Buffer.from(config.keyId+':'+config.secret).toString('base64'),'Content-Type':'application/json'},
      ...(body?{body:JSON.stringify(body)}:{})});
    if(!response.ok){await response.body?.cancel();throw error('Razorpay could not complete this request. Check payment status before trying again.',502);}
    return response.json();
  };
}
function snapshot(pkg:any){return {name:pkg.name,packageType:pkg.package_type,pricePaise:pkg.price_paise,
  durationMonths:pkg.duration_months,messageLimit:pkg.message_limit,contactLimit:pkg.contact_limit,automationLimit:pkg.automation_limit};}
function monthEnd(start:Date,months:number){const end=new Date(start);const day=end.getUTCDate();end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+months);const last=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();end.setUTCDate(Math.min(day,last));return end;}
const providerId=(id:unknown,prefix:string)=>typeof id==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9]+$').test(id);
export function createRazorpayBilling(database:Database,gateway:Gateway,env=process.env){
  const config=()=>paymentConfiguration(env);
  async function tx<T>(work:(client:Client)=>Promise<T>):Promise<T>{
    const c=database.connect?await database.connect():database;
    try{await c.query('BEGIN');const result=await work(c);await c.query('COMMIT');return result;}
    catch(e){await c.query('ROLLBACK');throw e;}finally{c.release?.();}
  }
  async function owned(id:string,owner:number){
    const row=(await database.query('SELECT * FROM billing_checkouts WHERE id=$1 AND owner_user_id=$2',[id,owner])).rows[0];
    if(!row)throw error('Payment session not found.',404);return row;
  }
  async function authorizeToken(token:string){
    if(!/^[a-f0-9]{64}$/.test(token))throw error('Checkout link expired. Open Billing to continue.',410);
    const row=(await database.query('SELECT * FROM billing_checkouts WHERE token_hash=$1 AND expires_at>NOW()',[hash(token)])).rows[0];
    if(!row)throw error('Checkout link expired. Open Billing to continue.',410);
    if(row.gateway_key_id!==config().keyId)throw error('Payment configuration changed. Contact support to reconcile this payment.',409);
    return row;
  }
  async function link(row:any){
    const token=randomBytes(32).toString('hex');
    await database.query("UPDATE billing_checkouts SET token_hash=$2,expires_at=NOW()+INTERVAL '30 minutes',updated_at=NOW() WHERE id=$1",[row.id,hash(token)]);
    return {checkoutId:row.id,token,kind:row.kind,status:row.status,amountPaise:row.snapshot.pricePaise,mode:config().mode};
  }
  async function create(owner:number,packageId:number,kind:string,requestKey:string,consent:boolean){
    if(!config().configured)throw error('Payments are not configured. Contact GreetSync support.',503);
    if(!['ONCE','AUTOPAY'].includes(kind)||!/^[A-Za-z0-9_-]{8,128}$/.test(requestKey))throw error('Invalid payment request.');
    if(kind==='AUTOPAY'&&!consent)throw error('Please approve the AutoPay terms before continuing.');
    const result=await tx(async c=>{
      await c.query('SELECT pg_advisory_xact_lock(81725,1)');
      const saved=(await c.query('SELECT key_id FROM billing_gateway_settings WHERE id=1')).rows[0];
      if(saved&&saved.key_id!==config().keyId)throw error('Payment configuration is refreshing. Try again shortly.',409);
      await c.query('SELECT pg_advisory_xact_lock(81724,$1)',[owner]);
      const user=(await c.query("SELECT * FROM users WHERE id=$1 AND role<>'admin' AND is_active=TRUE AND approval_status IN ('ACTIVE','APPROVED')",[owner])).rows[0];
      if(!user)throw error('An active business account is required.',403);
      const pkg=(await c.query('SELECT * FROM subscription_packages WHERE id=$1 AND is_active=TRUE',[packageId])).rows[0];
      if(!pkg||pkg.price_paise<=0||!Number.isSafeInteger(pkg.price_paise))throw error('Select an available paid package.');
      if(!Number.isInteger(pkg.duration_months)||pkg.duration_months<1||pkg.duration_months>60)throw error('The package duration is invalid. Contact the administrator.');
      if(kind==='AUTOPAY'&&pkg.package_type!=='BASE')throw error('AutoPay applies to base packages. Message add-ons are one-time purchases.');
      const base=(await c.query("SELECT s.*,s.starts_at AT TIME ZONE 'UTC' AS starts_at,s.ends_at AT TIME ZONE 'UTC' AS ends_at,p.package_type FROM user_subscriptions s JOIN subscription_packages p ON p.id=s.package_id WHERE s.user_id=$1 AND s.status='ACTIVE' AND s.ends_at>(NOW() AT TIME ZONE 'UTC') AND ($2::boolean=FALSE OR s.starts_at<=(NOW() AT TIME ZONE 'UTC')) AND COALESCE(s.package_snapshot->>'packageType',p.package_type)='BASE' ORDER BY s.ends_at DESC LIMIT 1",[owner,pkg.package_type==='MESSAGE_ADDON'])).rows[0];
      if(pkg.package_type==='MESSAGE_ADDON'&&(!base||new Date(base.starts_at)>new Date()))throw error('Activate a base package before buying message credits.',409);
      if(pkg.package_type==='BASE'&&base&&base.package_id!==packageId)throw error('Your current base plan is still active. Renew the same plan or change plans after it expires.',409);
      const rows=(await c.query("SELECT * FROM billing_checkouts WHERE owner_user_id=$1 AND (request_key=$2 OR status IN ('CREATING','UNCERTAIN','READY','AUTHENTICATED','ACTIVE','PENDING','HALTED','CANCEL_REQUESTED')) ORDER BY created_at DESC",[owner,requestKey])).rows;
      const previous=rows.find((row:any)=>row.request_key===requestKey);
      if(previous&&(previous.package_id!==packageId||previous.kind!==kind))throw error('This payment request was used for different details.',409);
      const existing=previous||rows.find((row:any)=>(pkg.package_type==='BASE'&&row.kind==='AUTOPAY')||row.status==='CREATING'||row.status==='UNCERTAIN'||(row.kind==='ONCE'&&row.status==='READY'));
      if(previous&&['PAID','CANCELLED','COMPLETED','EXPIRED'].includes(previous.status))throw error('This checkout is closed. Start a new payment request.',409);
      if(existing){
        if(['CREATING','UNCERTAIN'].includes(existing.status))throw error('A previous checkout needs reconciliation. Do not pay again; contact support with reference '+existing.id,409);
        if(existing.kind==='AUTOPAY'&&existing.status!=='READY')throw error('AutoPay is already configured. Manage it in Billing instead of starting another payment.',409);
        if(existing.kind!==kind||existing.package_id!==packageId)throw error('Finish or cancel your existing checkout first.',409);
        if(existing.gateway_key_id!==config().keyId)throw error('Payment configuration changed; reconcile the earlier checkout first.',409);
        return {row:existing,existing:true};
      }
      const id=randomUUID();
      const row=(await c.query('INSERT INTO billing_checkouts(id,owner_user_id,package_id,request_key,kind,snapshot,gateway_key_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[id,owner,packageId,requestKey,kind,JSON.stringify({...snapshot(pkg),autoPayCycles:Math.min(config().cycles,Math.max(1,Math.floor(96/pkg.duration_months))),autoPayTermsVersion:kind==='AUTOPAY'?'2026-12-01':null}),config().keyId])).rows[0];
      return {row,existing:false,start:kind==='AUTOPAY'&&base?Math.ceil(+new Date(base.ends_at)/1000):null};
    });
    if(result.existing)return link(result.row);
    const row=result.row;
    try{
      if(kind==='ONCE'){
        const order=await gateway('orders','POST',{amount:row.snapshot.pricePaise,currency:'INR',receipt:row.id,notes:{greetsync_checkout:row.id}});
        if(!providerId(order.id,'order')||order.amount!==row.snapshot.pricePaise||order.currency!=='INR')throw error('Unexpected checkout response.',502);
        await database.query("UPDATE billing_checkouts SET order_id=$2,status='READY',updated_at=NOW() WHERE id=$1",[row.id,order.id]);
      }else{
        const plan=await gateway('plans','POST',{period:'monthly',interval:row.snapshot.durationMonths,item:{name:row.snapshot.name,amount:row.snapshot.pricePaise,currency:'INR'},notes:{greetsync_checkout:row.id}});
        if(!providerId(plan.id,'plan'))throw error('Unexpected AutoPay plan response.',502);
        await database.query('UPDATE billing_checkouts SET plan_id=$2 WHERE id=$1',[row.id,plan.id]);
        const subscription=await gateway('subscriptions','POST',{plan_id:plan.id,total_count:row.snapshot.autoPayCycles,quantity:1,customer_notify:1,notes:{greetsync_checkout:row.id},...(result.start?{start_at:result.start}:{})});
        if(!providerId(subscription.id,'sub')||subscription.plan_id!==plan.id)throw error('Unexpected AutoPay response.',502);
        await database.query("UPDATE billing_checkouts SET subscription_id=$2,status='READY',updated_at=NOW() WHERE id=$1",[row.id,subscription.id]);
      }
    }catch(e){
      await database.query("UPDATE billing_checkouts SET status='UNCERTAIN',last_error='Provider checkout creation needs reconciliation.',updated_at=NOW() WHERE id=$1",[row.id]);
      throw error('Checkout could not be confirmed. Do not pay again. Contact support with reference '+row.id,502);
    }
    return link(await owned(row.id,owner));
  }
  async function subscriptionInvoices(id:string,invoiceId:string){
    for(let skip=0;skip<1200;skip+=100){
      const page=await gateway('invoices?subscription_id='+encodeURIComponent(id)+'&count=100&skip='+skip);
      const found=(page.items||[]).find((invoice:any)=>invoice.id===invoiceId);
      if(found)return found;
      if(!page.items||page.items.length<100)break;
    }
    throw error('The captured payment is not a recurring invoice for this AutoPay agreement.',409);
  }
  async function grant(row:any,payment:any,period?:{start:number;end:number},invoiceId?:string){
    return tx(async c=>{
      await c.query('SELECT pg_advisory_xact_lock(81724,$1)',[row.owner_user_id]);
      const previous=(await c.query('SELECT * FROM billing_payments WHERE payment_id=$1 FOR UPDATE',[payment.id])).rows[0];
      if(previous?.grant_id){
        let state=previous.status;
        if(Number(payment.amount_refunded||0)>0){
          const full=Number(payment.amount_refunded)>=payment.amount;state=full?'REFUNDED':'PARTIAL_REFUND';
          await c.query('UPDATE billing_payments SET status=$2,updated_at=NOW() WHERE payment_id=$1',[payment.id,state]);
          if(full)await c.query("UPDATE user_subscriptions SET status='CANCELLED',updated_at=NOW() WHERE id=$1",[previous.grant_id]);
        }
        return {status:state,activated:false,grantId:previous.grant_id};
      }
      if(previous&&previous.checkout_id!==row.id)throw error('Payment ownership does not match.',409);
      const user=(await c.query('SELECT is_active,approval_status FROM users WHERE id=$1 FOR UPDATE',[row.owner_user_id])).rows[0];
      let start:Date=period?new Date(period.start*1000):new Date();
      let end:Date=period?new Date(period.end*1000):monthEnd(start,row.snapshot.durationMonths);
      let review=!user?.is_active||!['ACTIVE','APPROVED'].includes(user.approval_status);
      if(row.kind==='ONCE'&&(await c.query('SELECT 1 FROM billing_payments WHERE checkout_id=$1 AND grant_id IS NOT NULL',[row.id])).rows.length)review=true;
      const base=(await c.query("SELECT s.*,s.starts_at AT TIME ZONE 'UTC' AS starts_at,s.ends_at AT TIME ZONE 'UTC' AS ends_at,p.package_type FROM user_subscriptions s JOIN subscription_packages p ON p.id=s.package_id WHERE s.user_id=$1 AND s.status='ACTIVE' AND s.ends_at>(NOW() AT TIME ZONE 'UTC') AND ($2::boolean=FALSE OR s.starts_at<=(NOW() AT TIME ZONE 'UTC')) AND COALESCE(s.package_snapshot->>'packageType',p.package_type)='BASE' ORDER BY s.ends_at DESC LIMIT 1",[row.owner_user_id,row.snapshot.packageType==='MESSAGE_ADDON'])).rows[0];
      if(row.snapshot.packageType==='MESSAGE_ADDON'){
        if(!base||new Date(base.starts_at)>new Date())review=true;
        else end=new Date(Math.min(+end,+new Date(base.ends_at)));
      }else if(base){
        if(base.package_id!==row.package_id)review=true;
        else if(row.kind==='ONCE'){start=new Date(base.ends_at);end=monthEnd(start,row.snapshot.durationMonths);}
      }
      const refunded=Number(payment.amount_refunded||0)>=Number(payment.amount),partialRefund=!refunded&&Number(payment.amount_refunded||0)>0;
      if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start)review=true;
      const status=refunded?'REFUNDED':review?'REVIEW':partialRefund?'PARTIAL_REFUND':'CAPTURED';
      await c.query(`INSERT INTO billing_payments(payment_id,checkout_id,owner_user_id,amount_paise,currency,status,cycle_start,cycle_end,invoice_id)
        VALUES($1,$2,$3,$4,'INR',$5,$6,$7,$8) ON CONFLICT(payment_id) DO UPDATE SET status=EXCLUDED.status,updated_at=NOW()`,
        [payment.id,row.id,row.owner_user_id,payment.amount,status,start,end,invoiceId||null]);
      if(refunded||review)return {status,activated:false};
      await c.query("UPDATE user_subscriptions SET status='CANCELLED',notes='Replaced by a verified online payment.',updated_at=NOW() WHERE user_id=$1 AND package_id=$2 AND status='PENDING'",[row.owner_user_id,row.package_id]);
      const [granted]=(await c.query(`INSERT INTO user_subscriptions(user_id,package_id,status,starts_at,ends_at,price_paise_snapshot,message_limit_snapshot,package_snapshot,notes)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,[row.owner_user_id,row.package_id,end<=new Date()?'EXPIRED':'ACTIVE',start.toISOString(),end.toISOString(),
        row.snapshot.pricePaise,row.snapshot.messageLimit,JSON.stringify(row.snapshot),'Verified Razorpay payment '+payment.id])).rows;
      await c.query('UPDATE billing_payments SET grant_id=$2 WHERE payment_id=$1',[payment.id,granted.id]);
      await c.query("UPDATE billing_checkouts SET status=CASE WHEN kind='ONCE' THEN 'PAID' WHEN status IN ('CANCELLED','COMPLETED','EXPIRED') THEN status ELSE 'ACTIVE' END,last_error=NULL,updated_at=NOW() WHERE id=$1",[row.id]);
      return {status,activated:true,grantId:granted.id,startsAt:start,endsAt:end};
    });
  }
  async function applyPayment(row:any,paymentId:string,evidence?:any){
    if(!providerId(paymentId,'pay'))throw error('Invalid payment reference.');
    if(row.gateway_key_id!==config().keyId)throw error('Payment configuration changed. Reconcile using the original gateway account.',409);
    const payment=await gateway('payments/'+paymentId);
    if(payment.id!==paymentId||!['captured','refunded'].includes(payment.status))return {status:'PENDING',activated:false};
    if(row.kind==='AUTOPAY'&&!providerId(payment.invoice_id,'inv'))return {status:'AUTHENTICATED',activated:false};
    if(payment.amount!==row.snapshot.pricePaise||payment.currency!=='INR')throw error('Captured amount does not match the selected package.',409);
    if(row.kind==='ONCE'){
      if(payment.order_id!==row.order_id)throw error('This payment belongs to another order.',409);
      const order=await gateway('orders/'+row.order_id);
      if(order.status!=='paid'||order.amount!==row.snapshot.pricePaise||order.amount_paid!==row.snapshot.pricePaise||order.currency!=='INR')throw error('Order has not been fully paid.',409);
      return grant(row,payment);
    }
    // A small mandate-authentication payment is never a package purchase.
    if(!providerId(payment.invoice_id,'inv'))return {status:'AUTHENTICATED',activated:false};
    const invoice=await subscriptionInvoices(row.subscription_id,payment.invoice_id);
    if(invoice.status!=='paid'||invoice.payment_id!==payment.id||invoice.order_id!==payment.order_id||invoice.currency!=='INR'||invoice.amount_paid!==payment.amount)throw error('The recurring invoice is not fully paid.',409);
    const subscription=await gateway('subscriptions/'+row.subscription_id);
    if(subscription.plan_id!==row.plan_id||subscription.quantity!==1)throw error('AutoPay plan does not match.',409);
    let start=Number(invoice.billing_start),end=Number(invoice.billing_end);
    if(!start||!end){
      const source=evidence?.id===row.subscription_id&&evidence.plan_id===row.plan_id?evidence:subscription;
      start=Number(source.current_start);end=Number(source.current_end);
      if(!start||!end||payment.created_at<start-86400||payment.created_at>=end)throw error('Recurring billing period requires reconciliation.',409);
    }
    return grant(row,payment,{start,end},invoice.id);
  }
  async function failedPayment(row:any,id:string){
    if(row.kind!=='ONCE'||!providerId(id,'pay'))return;
    const payment=await gateway('payments/'+id);
    if(payment.status==='captured')return applyPayment(row,id);
    if(payment.status!=='failed'||payment.order_id!==row.order_id||payment.amount!==row.snapshot.pricePaise||payment.currency!=='INR')return;
    await database.query(`INSERT INTO billing_payments(payment_id,checkout_id,owner_user_id,amount_paise,currency,status)
      VALUES($1,$2,$3,$4,'INR','FAILED') ON CONFLICT(payment_id) DO NOTHING`,[id,row.id,row.owner_user_id,payment.amount]);
  }
  async function verify(row:any,body:any){
    const paymentId=String(body?.razorpay_payment_id||'');
    const expected=row.kind==='ONCE'?row.order_id+'|'+paymentId:paymentId+'|'+row.subscription_id;
    if((row.kind==='ONCE'?body.razorpay_order_id!==row.order_id:body.razorpay_subscription_id!==row.subscription_id)||!validPaymentSignature(expected,body?.razorpay_signature,config().secret))throw error('Payment verification failed.',400);
    if(row.kind==='AUTOPAY')await syncAgreement(row);
    return applyPayment(row,paymentId);
  }
  async function syncAgreement(row:any){
    if(!row.subscription_id)return;
    const remote=await gateway('subscriptions/'+row.subscription_id);
    if(remote.id!==row.subscription_id||remote.plan_id!==row.plan_id)throw error('AutoPay agreement does not match.',409);
    const state=String(remote.status).toUpperCase();
    await database.query("UPDATE billing_checkouts SET status=CASE WHEN status IN ('CANCELLED','COMPLETED','EXPIRED') THEN status ELSE $2 END,updated_at=NOW() WHERE id=$1",[row.id,state==='CREATED'?'READY':state]);
    return remote;
  }
  async function reconcile(owner:number,id:string){
    const row=await owned(id,owner);
    if(!config().configured||row.gateway_key_id!==config().keyId)throw error('Original payment credentials are required to reconcile.',503);
    let confirmationPending=false;
    if(row.order_id){
      const payments=await gateway('orders/'+row.order_id+'/payments');
      confirmationPending=(payments.items||[]).some((p:any)=>['authorized','created'].includes(p.status));
      for(const p of payments.items||[]){if(['captured','refunded'].includes(p.status))await applyPayment(row,p.id);else if(p.status==='failed')await failedPayment(row,p.id);}
    }else if(row.subscription_id){
      await syncAgreement(row);
      // Current invoices first; paid grants are idempotent by provider payment ID.
      for(let skip=0;skip<1200;skip+=100){
        const invoices=await gateway('invoices?subscription_id='+encodeURIComponent(row.subscription_id)+'&count=100&skip='+skip);
        for(const invoice of invoices.items||[])if(invoice.status==='paid'&&invoice.payment_id)await applyPayment(row,invoice.payment_id);
        if(!invoices.items||invoices.items.length<100)break;
      }
    }
    return {...await status(owner,id),confirmationPending};
  }
  async function cancel(owner:number,id:string){
    const row=await owned(id,owner);
    if(row.kind==='AUTOPAY'){
      if(!config().configured||row.gateway_key_id!==config().keyId)throw error('Original payment credentials are required to cancel AutoPay.',503);
      if(!row.subscription_id)throw error('Provider creation is uncertain. Contact support to locate and cancel the agreement.',409);
      await database.query("UPDATE billing_checkouts SET status='CANCEL_REQUESTED',updated_at=NOW() WHERE id=$1",[id]);
      const remote=await gateway('subscriptions/'+row.subscription_id);
      if(!['cancelled','completed','expired'].includes(remote.status))await gateway('subscriptions/'+row.subscription_id+'/cancel','POST',{cancel_at_cycle_end:0});
      const confirmed=await gateway('subscriptions/'+row.subscription_id);
      if(!['cancelled','completed','expired'].includes(confirmed.status))throw error('Cancellation is pending confirmation. Check status before creating another AutoPay agreement.',409);
    }else{
      if(row.status==='PAID')throw error('This payment is complete. Contact support for refunds.',409);
      if(!row.order_id)throw error('Checkout creation is uncertain. Contact support before paying again.',409);
    }
    await database.query("UPDATE billing_checkouts SET status=CASE WHEN kind='ONCE' AND status='PAID' THEN status ELSE 'CANCELLED' END,token_hash=NULL,updated_at=NOW() WHERE id=$1",[id]);
    return {success:true,message:row.kind==='AUTOPAY'?'Future AutoPay charges stopped. Paid package access remains valid until its end date.':'Checkout closed. If money was deducted, check payment status before paying again.'};
  }
  // Serialize account closure against new checkouts and payment grants. Provider
  // cancellation is confirmed before the caller disables or removes the account.
  async function closeAccount(owner:number,finalize:(client:Client)=>Promise<void>){
    return tx(async c=>{
      await c.query('SELECT pg_advisory_xact_lock(81724,$1)',[owner]);
      const agreements=(await c.query("SELECT id FROM billing_checkouts WHERE owner_user_id=$1 AND kind='AUTOPAY' AND status NOT IN ('CANCELLED','COMPLETED','EXPIRED')",[owner])).rows;
      for(const agreement of agreements)await cancel(owner,agreement.id);
      await c.query('UPDATE billing_checkouts SET token_hash=NULL WHERE owner_user_id=$1',[owner]);
      await finalize(c);
    });
  }
  async function status(owner:number,id:string){
    const row=await owned(id,owner);
    const payments=(await database.query('SELECT payment_id,amount_paise,currency,status,grant_id,cycle_start,cycle_end,created_at FROM billing_payments WHERE checkout_id=$1 ORDER BY created_at DESC LIMIT 50',[id])).rows;
    return {id:row.id,kind:row.kind,status:row.status,package:row.snapshot,payments,lastError:row.last_error};
  }
  async function history(owner:number|null,before?:string){
    let cursor:any=null;
    if(before){try{cursor=JSON.parse(Buffer.from(before,'base64url').toString('utf8'));}catch{throw error('Invalid payment history cursor.');}
      if(before.length>500||!Number.isFinite(Date.parse(cursor?.at))||!/^[a-f0-9-]{36}$/.test(cursor?.id||''))throw error('Invalid payment history cursor.');}
    const rows=(await database.query(`SELECT c.id,c.owner_user_id,c.package_id,c.kind,c.status,c.snapshot,c.subscription_id,c.order_id,c.created_at,c.created_at::text AS cursor_time,c.last_error,
      u.name AS owner_name,u.business_name,COALESCE((SELECT jsonb_agg(to_jsonb(p)) FROM
       (SELECT payment_id,amount_paise,currency,status,grant_id,cycle_start,cycle_end,created_at FROM billing_payments WHERE checkout_id=c.id ORDER BY created_at DESC LIMIT 12)p),'[]'::jsonb) AS payments
      FROM billing_checkouts c JOIN users u ON u.id=c.owner_user_id WHERE ($1::int IS NULL OR c.owner_user_id=$1)
      AND ($2::timestamptz IS NULL OR (c.created_at,c.id)<($2::timestamptz,$3::text)) ORDER BY c.created_at DESC,c.id DESC LIMIT 51`,[owner,cursor?.at||null,cursor?.id||null])).rows;
    const items=rows.slice(0,50),last=items.at(-1);
    return {items,nextCursor:rows.length>50?Buffer.from(JSON.stringify({at:last.cursor_time,id:last.id})).toString('base64url'):null};
  }
  async function recover(owner:number,id:string,remoteId:string){
    const row=await owned(id,owner);
    if(!['UNCERTAIN','CREATING'].includes(row.status))throw error('This checkout does not require recovery.',409);
    if(row.gateway_key_id!==config().keyId)throw error('Use the original payment account keys.',409);
    const prefix=row.kind==='ONCE'?'order':'sub';
    if(!providerId(remoteId,prefix))throw error('Enter the matching Razorpay order or subscription ID.');
    const remote=await gateway((row.kind==='ONCE'?'orders/':'subscriptions/')+remoteId);
    if(remote.notes?.greetsync_checkout!==row.id)throw error('Provider reference belongs to another checkout.',409);
    let planId:string|null=null;
    if(row.kind==='ONCE'){
      if(remote.amount!==row.snapshot.pricePaise||remote.currency!=='INR')throw error('Provider order does not match the package.',409);
    }else{
      const plan=await gateway('plans/'+remote.plan_id);planId=remote.plan_id;
      if(remote.quantity!==1||plan.item?.amount!==row.snapshot.pricePaise||plan.item?.currency!=='INR'||plan.period!=='monthly'||plan.interval!==row.snapshot.durationMonths)throw error('Provider agreement does not match the package.',409);
    }
    await tx(async c=>{await c.query('SELECT pg_advisory_xact_lock(81724,$1)',[owner]);
      await c.query("UPDATE billing_checkouts SET order_id=$2,subscription_id=$3,plan_id=$4,status='READY',last_error=NULL,updated_at=NOW() WHERE id=$1 AND status IN ('UNCERTAIN','CREATING')",[id,row.kind==='ONCE'?remoteId:null,row.kind==='AUTOPAY'?remoteId:null,planId]);});
    return reconcile(owner,id);
  }
  async function webhook(raw:Buffer,signature:unknown,eventId:unknown){
    if(!config().configured||!validPaymentSignature(raw.toString('utf8'),signature,config().webhook))throw error('Invalid payment webhook signature.',400);
    const event=JSON.parse(raw.toString('utf8'));
    const id=typeof eventId==='string'&&eventId.length<=200?eventId:hash(raw.toString('utf8'));
    if((await database.query('SELECT 1 FROM billing_webhook_events WHERE id=$1',[id])).rows.length)return {duplicate:true};
    const payment=event.payload?.payment?.entity;
    const sub=event.payload?.subscription?.entity;
    const refund=event.payload?.refund?.entity;
    const row=(await database.query('SELECT * FROM billing_checkouts WHERE ($1::text IS NOT NULL AND subscription_id=$1) OR ($2::text IS NOT NULL AND order_id=$2) LIMIT 1',[sub?.id||null,payment?.order_id||null])).rows[0];
    if(row){
      if(event.event==='payment.failed'&&payment?.id)await failedPayment(row,payment.id);
      if(['payment.captured','subscription.charged','invoice.paid'].includes(event.event)&&payment?.id)await applyPayment(row,payment.id,event.event==='subscription.charged'?sub:undefined);
      if(event.event?.startsWith('subscription.')&&sub?.id)await syncAgreement(row);
    }
    if(event.event==='refund.processed'&&refund?.payment_id){
      const remote=await gateway('payments/'+refund.payment_id);
      await tx(async c=>{
        const saved=(await c.query('SELECT * FROM billing_payments WHERE payment_id=$1 FOR UPDATE',[refund.payment_id])).rows[0];
        if(!saved)return;
        const full=Number(remote.amount_refunded)>=Number(remote.amount);
        await c.query('UPDATE billing_payments SET status=$2,updated_at=NOW() WHERE payment_id=$1',[refund.payment_id,full?'REFUNDED':'PARTIAL_REFUND']);
        if(full&&saved.grant_id)await c.query("UPDATE user_subscriptions SET status='CANCELLED',updated_at=NOW() WHERE id=$1",[saved.grant_id]);
      });
    }
    await database.query('INSERT INTO billing_webhook_events(id,event_type) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,String(event.event||'unknown').slice(0,100)]);
    return {success:true};
  }
  return {create,owned,authorizeToken,verify,reconcile,cancel,status,history,recover,webhook,syncAgreement,applyPayment,closeAccount,config};
}
