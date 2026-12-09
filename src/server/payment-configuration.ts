import {encryptSecret,decryptSecret} from './credential-crypto.ts';
import {paymentConfiguration,razorpayGateway} from './razorpay-billing.ts';

// Server-only settings. Public APIs never return either secret or ciphertext.
export function paymentSettings(database:any,environment:any,check?:(candidate:any)=>Promise<void>){
  const active={...environment};let source='environment',until=0,pending:Promise<void>|null=null;
  async function refresh(force=false){
    if(!force&&Date.now()<until)return;
    if(pending)return pending;
    pending=(async()=>{
      const row=(await database.query('SELECT * FROM billing_gateway_settings WHERE id=1')).rows[0];
      Object.assign(active,{RAZORPAY_KEY_ID:environment.RAZORPAY_KEY_ID||'',RAZORPAY_KEY_SECRET:environment.RAZORPAY_KEY_SECRET||'',RAZORPAY_WEBHOOK_SECRET:environment.RAZORPAY_WEBHOOK_SECRET||'',RAZORPAY_AUTOPAY_CYCLES:environment.RAZORPAY_AUTOPAY_CYCLES||'12'});
      source=row?'admin':'environment';
      if(row)Object.assign(active,{RAZORPAY_KEY_ID:row.key_id,RAZORPAY_KEY_SECRET:decryptSecret(row.key_secret_encrypted),RAZORPAY_WEBHOOK_SECRET:decryptSecret(row.webhook_secret_encrypted),RAZORPAY_AUTOPAY_CYCLES:String(row.cycles)});
      until=Date.now()+30000;
    })();
    try{await pending;}finally{pending=null;}
  }
  function summary(){const c=paymentConfiguration(active);return {configured:c.configured,mode:c.mode,keyId:c.keyId,cycles:c.cycles,source,
    hasKeySecret:!!c.secret,hasWebhookSecret:!!c.webhook,
    webhookUrl:String(active.PUBLIC_BASE_URL||active.APP_URL||'').replace(/\/$/,'')+'/api/webhooks/razorpay'};}
  async function save(body:any){
    await refresh(true);
    const keyId=String(body?.keyId||'').trim(),same=keyId===active.RAZORPAY_KEY_ID;
    const secret=String(body?.keySecret||'').trim()||(same?active.RAZORPAY_KEY_SECRET:''),webhook=String(body?.webhookSecret||'').trim()||active.RAZORPAY_WEBHOOK_SECRET;
    const cycles=Number(body?.cycles??12);
    const candidate={...active,RAZORPAY_KEY_ID:keyId,RAZORPAY_KEY_SECRET:secret,RAZORPAY_WEBHOOK_SECRET:webhook,RAZORPAY_AUTOPAY_CYCLES:String(cycles)};
    if(!paymentConfiguration(candidate).configured||!Number.isInteger(cycles)||cycles<1||cycles>120)throw Object.assign(new Error('Enter a valid Razorpay key ID, key secret, webhook secret (16+ characters) and 1–120 renewal cycles.'),{statusCode:400});
    if(environment.NODE_ENV==='production'&&!String(environment.CREDENTIAL_ENCRYPTION_KEY||environment.AUTH_TOKEN_SECRET||'').trim())throw Object.assign(new Error('Configure the existing server encryption key before saving payment credentials.'),{statusCode:503});
    // Read-only provider request checks the key pair. Never create a test charge.
    try{if(check)await check(candidate);else await razorpayGateway(candidate)('orders?count=1');}
    catch{throw Object.assign(new Error('Razorpay could not verify these API keys. Check the key pair and network connection; no settings were changed.'),{statusCode:400});}
    const client=database.connect?await database.connect():database;
    try{
      await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(81725,1)');
      const blocking=(await client.query("SELECT 1 FROM billing_checkouts WHERE gateway_key_id<>$1 AND status NOT IN ('PAID','CANCELLED','COMPLETED','EXPIRED') LIMIT 1",[keyId])).rows;
      if(blocking.length)throw Object.assign(new Error('Finish or cancel existing checkouts and AutoPay agreements before changing the Razorpay account or mode.'),{statusCode:409});
      await client.query(`INSERT INTO billing_gateway_settings(id,key_id,key_secret_encrypted,webhook_secret_encrypted,cycles)
        VALUES(1,$1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET key_id=EXCLUDED.key_id,key_secret_encrypted=EXCLUDED.key_secret_encrypted,webhook_secret_encrypted=EXCLUDED.webhook_secret_encrypted,cycles=EXCLUDED.cycles,updated_at=NOW()`,
        [keyId,encryptSecret(secret),encryptSecret(webhook),cycles]);
      await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release?.();}
    await refresh(true);return summary();
  }
  return {active,refresh,summary,save};
}
