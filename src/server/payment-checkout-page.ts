const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function paymentCheckoutPage(row:any,keyId:string,nonce:string,cycles:number,returnUrl='greetsync://payment-return'){
  const options={key:keyId,name:'GreetSync',description:row.snapshot.name,
    ...(row.kind==='AUTOPAY'?{subscription_id:row.subscription_id}:{order_id:row.order_id,amount:row.snapshot.pricePaise,currency:'INR'}),
    retry:{enabled:false},theme:{color:'#08A96B'}};
  const json=JSON.stringify(options).replace(/</g,'\\u003c');
  const amount=(row.snapshot.pricePaise/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GreetSync secure checkout</title>
  <style>body{font:16px system-ui;background:#f2f8f5;color:#142a26;padding:24px;margin:0}main{max-width:460px;margin:6vh auto;background:white;border:1px solid #dcebe4;border-radius:24px;padding:28px;box-shadow:0 12px 50px #14382a0a}h1{font-size:25px}h2{font-size:32px}button{width:100%;padding:16px;border-radius:14px;border:0;background:#08a96b;color:white;font:700 16px system-ui;margin:8px 0;cursor:pointer}button.secondary{background:#edf7f2;color:#096d46}button:disabled{opacity:.5}p{line-height:1.6}small{color:#61746e}#status{padding:14px;background:#f0f6f3;border-radius:12px;white-space:pre-line}</style></head>
  <body><main><strong>GreetSync</strong><h1>${escapeHtml(row.snapshot.name)}</h1><h2>${escapeHtml(amount)}</h2><p>${row.kind==='AUTOPAY'?`AutoPay: charged every ${Number(row.snapshot.durationMonths)} month(s), for up to ${Number(row.snapshot.autoPayCycles||cycles)} billing cycles. Razorpay will ask you to authorize the mandate. You can turn off future renewals in Billing.`:'One-time package payment. No automatic renewal.'}</p>
  <button id="pay" hidden>Retry loading Razorpay</button><p id="status" role="status">Opening Razorpay payment options…</p><a id="return" href="${escapeHtml(returnUrl)}">Return to GreetSync</a><p><small>Payment details are entered in Razorpay. GreetSync confirms the payment automatically and then returns you to the app.</small></p></main>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script><script nonce="${nonce}">
  const options=${json},returnUrl=${JSON.stringify(returnUrl).replace(/</g,'\\u003c')},pay=document.getElementById('pay'),status=document.getElementById('status');
  let opened=false,finishing=false,returned=false;
  function back(message){if(returned)return;returned=true;status.textContent=message;setTimeout(()=>location.replace(returnUrl),600);}
  async function send(action,data){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),25000);
    try{const response=await fetch(location.pathname+'/'+action,{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(data||{})});const result=await response.json();if(!response.ok)throw new Error(result.error||'Payment confirmation is pending. GreetSync will check automatically.');return result;}
    finally{clearTimeout(timeout);}
  }
  function granted(result){return(['CAPTURED','PARTIAL_REFUND'].includes(result.status)&&result.grantId)|| (result.payments||[]).some(p=>['CAPTURED','PARTIAL_REFUND'].includes(p.status)&&p.grant_id);}
  async function finish(data,reason){
    if(finishing||returned)return;finishing=true;pay.hidden=true;status.textContent='Confirming your payment securely…';
    try{
      let result=await send(data?'verify':'status',data);
      if(data&&!granted(result)&&!['AUTHENTICATED','CANCELLED','EXPIRED'].includes(result.status)){
        for(let attempt=0;attempt<3&&!granted(result);attempt++){
          await new Promise(resolve=>setTimeout(resolve,2000));result=await send('status');
        }
      }
      back(granted(result)?'Payment confirmed. Returning to GreetSync…':result.status==='AUTHENTICATED'?'AutoPay authorized. Returning to GreetSync; access starts after the first charge.':result.confirmationPending?'Payment confirmation is pending. Returning to GreetSync…':reason==='failed'?'Payment failed. Returning to GreetSync to try again…':reason==='cancelled'?'Checkout closed. Returning to GreetSync…':'Confirmation pending. Returning to GreetSync…');
    }catch(error){back(error.message||'Returning to GreetSync to check payment status…');}
  }
  function open(){
    if(opened||finishing||returned)return;
    if(typeof Razorpay==='undefined'){status.textContent='Razorpay could not load. Retry with an internet connection or return to GreetSync.';pay.hidden=false;return;}
    opened=true;pay.hidden=true;
    try{
      const checkout=new Razorpay({...options,handler:data=>finish(data,'success'),modal:{ondismiss:()=>finish(null,'cancelled')}});
      checkout.on('payment.failed',()=>{finish(null,'failed');checkout.close();});checkout.open();
    }catch(error){opened=false;status.textContent='Checkout could not open. Retry or return to GreetSync.';pay.hidden=false;}
  }
  pay.onclick=()=>typeof Razorpay==='undefined'?location.reload():open();
  ${JSON.stringify(['PAID','AUTHENTICATED','ACTIVE','PENDING','HALTED','CANCEL_REQUESTED','CANCELLED','COMPLETED','EXPIRED'].includes(row.status))}?finish(null,'existing'):open();
  </script></body></html>`;
}
