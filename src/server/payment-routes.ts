import {paymentReturnUrl} from './payment-return.ts';
import {paymentSettings} from './payment-configuration.ts';
import {randomBytes} from 'node:crypto';
import {createRazorpayBilling,razorpayGateway} from './razorpay-billing.ts';
import {paymentCheckoutPage} from './payment-checkout-page.ts';

export function registerPaymentRoutes(app:any,database:any,requireAuth:any,requireAdmin:any,env=process.env,gateway?:Parameters<typeof createRazorpayBilling>[1]){
  const settings=paymentSettings(database,env);
  const billing=createRazorpayBilling(database,gateway||razorpayGateway(settings.active),settings.active);
  const sendError=(res:any,error:any)=>res.status(error.statusCode||503).json({error:error.statusCode?error.message:'Payment service temporarily unavailable. Check status before paying again.'});
  const windows=new Map<string,{count:number;until:number}>();
  const rate=(key:string,max=15)=>{
    const now=Date.now();let item=windows.get(key);
    if(!item||item.until<now){item={count:0,until:now+60000};windows.set(key,item);}
    if(++item.count>max)throw Object.assign(new Error('Please wait a minute before trying again.'),{statusCode:429});
    if(windows.size>5000)for(const [key,value]of windows)if(value.until<now)windows.delete(key);
  };
  const origin=()=>{
    const url=new URL(env.PUBLIC_BASE_URL||env.APP_URL||'');
    if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||
      (url.protocol!=='https:'&&!(env.NODE_ENV!=='production'&&['localhost','127.0.0.1'].includes(url.hostname))))throw Object.assign(new Error('Configure the public HTTPS backend URL before accepting payments.'),{statusCode:503});
    return url.origin;
  };
  app.use(['/api/billing','/api/admin/payments','/api/admin/billing','/api/admin/payment-configuration','/pay','/api/webhooks/razorpay'],async(_req:any,res:any,next:any)=>{
    try{await settings.refresh();next();}catch(error){sendError(res,error);}
  });
  app.get('/api/admin/payment-configuration',requireAuth,requireAdmin,async(_req:any,res:any)=>{
    try{await settings.refresh(true);res.set('Cache-Control','no-store').json(settings.summary());}catch(error){sendError(res,error);}
  });
  app.post('/api/admin/payment-configuration',requireAuth,requireAdmin,async(req:any,res:any)=>{
    try{rate('setup:'+req.user.id,5);res.set('Cache-Control','no-store').json(await settings.save(req.body));}catch(error){sendError(res,error);}
  });
  app.get('/api/billing/gateway',requireAuth,(_req:any,res:any)=>res.json({configured:billing.config().configured,mode:billing.config().mode,autoPay:true,cycles:billing.config().cycles}));
  app.post('/api/billing/checkout',requireAuth,async(req:any,res:any)=>{
    try{if(req.user.role==='admin')return res.status(403).json({error:'Use a business account to purchase a package.'});
      rate('create:'+req.user.id);const base=origin();
      const returnUrl=paymentReturnUrl(req.body?.returnUrl,env);
      const result=await billing.create(req.user.id,Number(req.body?.packageId),String(req.body?.kind||'ONCE'),String(req.body?.requestId||''),req.body?.autoPayConsent===true);
      res.set('Cache-Control','no-store');res.json({...result,token:undefined,checkoutUrl:base+'/pay/'+result.token+(returnUrl.startsWith('https:')||returnUrl.startsWith('http:')?'?return='+encodeURIComponent(returnUrl):'')});
    }catch(error){sendError(res,error);}
  });
  app.get('/api/billing/payments',requireAuth,async(req:any,res:any)=>{
    try{res.set('Cache-Control','no-store');res.json(await billing.history(req.user.id,req.query.before));}catch(error){sendError(res,error);}
  });
  app.get('/api/billing/checkouts/:id',requireAuth,async(req:any,res:any)=>{
    try{res.set('Cache-Control','no-store');res.json(await billing.status(req.user.id,req.params.id));}catch(error){sendError(res,error);}
  });
  for(const action of ['reconcile','cancel'])app.post('/api/billing/checkouts/:id/'+action,requireAuth,async(req:any,res:any)=>{
    try{rate(action+':'+req.user.id);res.json(await billing[action as 'reconcile'|'cancel'](req.user.id,req.params.id));}catch(error){sendError(res,error);}
  });
  app.get('/api/admin/payments',requireAuth,requireAdmin,async(req:any,res:any)=>{
    try{res.set('Cache-Control','no-store');res.json(await billing.history(null,req.query.before));}catch(error){sendError(res,error);}
  });
  for(const action of ['reconcile','cancel'])app.post('/api/admin/billing/checkouts/:id/'+action,requireAuth,requireAdmin,async(req:any,res:any)=>{
    try{rate('admin:'+req.user.id);const row=(await database.query('SELECT owner_user_id FROM billing_checkouts WHERE id=$1',[req.params.id])).rows[0];
      if(!row)return res.status(404).json({error:'Payment session not found.'});
      res.json(await billing[action as 'reconcile'|'cancel'](row.owner_user_id,req.params.id));
    }catch(error){sendError(res,error);}
  });
  app.post('/api/admin/billing/checkouts/:id/recover',requireAuth,requireAdmin,async(req:any,res:any)=>{
    try{rate('recover:'+req.user.id);const row=(await database.query('SELECT owner_user_id FROM billing_checkouts WHERE id=$1',[req.params.id])).rows[0];
      if(!row)return res.status(404).json({error:'Payment session not found.'});
      res.json(await billing.recover(row.owner_user_id,req.params.id,String(req.body?.providerId||'')));
    }catch(error){sendError(res,error);}
  });
  app.get('/pay/:token',async(req:any,res:any)=>{
    try{const row=await billing.authorizeToken(req.params.token);const nonce=randomBytes(16).toString('hex');
      res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
        'Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}' https://checkout.razorpay.com https://*.razorpay.com; style-src 'unsafe-inline'; frame-src https:; connect-src 'self' https://*.razorpay.com https://*.razorpay.in; img-src data: https:; base-uri 'none'; frame-ancestors 'none'; form-action https://*.razorpay.com`});
      res.type('html').send(paymentCheckoutPage(row,billing.config().keyId,nonce,billing.config().cycles,paymentReturnUrl(req.query.return,env)));
    }catch(error:any){res.status(error.statusCode||503).type('text').send(error.statusCode?error.message:'Checkout unavailable. Return to Billing to check payment status.');}
  });
  for(const action of ['verify','status'])app.post('/pay/:token/'+action,async(req:any,res:any)=>{
    try{if(req.headers.origin&&req.headers.origin!==origin())return res.status(403).json({error:'Invalid checkout origin.'});
      rate('public:'+req.params.token,30);const row=await billing.authorizeToken(req.params.token);
      res.set('Cache-Control','no-store');res.json(action==='verify'?await billing.verify(row,req.body):await billing.reconcile(row.owner_user_id,row.id));
    }catch(error){sendError(res,error);}
  });
  app.post('/api/webhooks/razorpay',async(req:any,res:any)=>{
    try{const raw=req.rawBody;if(!Buffer.isBuffer(raw)||raw.length>2_000_000)return res.status(400).json({error:'Invalid webhook body.'});
      res.json(await billing.webhook(raw,req.headers['x-razorpay-signature'],req.headers['x-razorpay-event-id']));
    }catch(error){sendError(res,error);}
  });
  return {...billing,closeAccount:async(owner:number,finalize:Parameters<typeof billing.closeAccount>[1])=>{await settings.refresh();return billing.closeAccount(owner,finalize);}};
}
