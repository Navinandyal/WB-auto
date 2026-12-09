import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/providers.dart';
import '../widgets/common.dart';

class RazorpaySetupScreen extends ConsumerStatefulWidget {
  const RazorpaySetupScreen({super.key});
  @override
  ConsumerState<RazorpaySetupScreen> createState()=>_RazorpaySetupScreenState();
}
class _RazorpaySetupScreenState extends ConsumerState<RazorpaySetupScreen> {
  final keyId=TextEditingController(),keySecret=TextEditingController(),webhookSecret=TextEditingController(),cycles=TextEditingController(text:'12');
  bool loading=true,busy=false;String? error;Map<String,dynamic> details={};
  @override
  void initState(){super.initState();_load();}
  @override
  void dispose(){keyId.dispose();keySecret.dispose();webhookSecret.dispose();cycles.dispose();super.dispose();}
  Future<void> _load()async{
    try{
      final result=(await ref.read(apiClientProvider).get('/api/admin/payment-configuration')) as Map;
      if(!mounted)return;
      setState((){details=result.cast<String,dynamic>();keyId.text='${result['keyId']??''}';cycles.text='${result['cycles']??12}';error=null;});
    }catch(e){if(mounted)setState(()=>error='$e');}
    finally{if(mounted)setState(()=>loading=false);}
  }
  Future<void> _save()async{
    if(busy)return;setState((){busy=true;error=null;});
    try{
      final result=await ref.read(apiClientProvider).post('/api/admin/payment-configuration',data:{
        'keyId':keyId.text.trim(),'keySecret':keySecret.text.trim(),'webhookSecret':webhookSecret.text.trim(),'cycles':int.tryParse(cycles.text)??0,
      });
      if(!mounted)return;
      keySecret.clear();webhookSecret.clear();setState(()=>details=(result as Map).cast<String,dynamic>());
      showAppMessage(context,'API keys verified and saved. Complete the webhook setup below.');
    }catch(e){if(mounted)setState(()=>error='$e');}
    finally{if(mounted)setState(()=>busy=false);}
  }
  @override
  Widget build(BuildContext context){
    final theme=Theme.of(context),accent=theme.colorScheme.primary;
    return Scaffold(appBar:AppBar(title:const Text('Razorpay setup')),body:ListView(padding:const EdgeInsets.all(20),children:[
      Row(children:[Icon(Icons.account_balance_outlined,color:accent,size:32),const SizedBox(width:12),
        const Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text('Accept package payments',style:TextStyle(fontSize:22,fontWeight:FontWeight.w900)),Text('One-time payments and optional AutoPay')]))]),
      const SizedBox(height:20),
      if(loading)const LinearProgressIndicator(),
      if(!loading)Card(child:Padding(padding:const EdgeInsets.all(16),child:Text(details['configured']==true?'${details['mode']=='live'?'LIVE':'TEST'} keys configured · ${details['source']=='admin'?'Saved in admin setup':'From server environment'}':'Payment configuration is incomplete. Add your merchant keys below.',style:const TextStyle(fontWeight:FontWeight.w700)))),
      const SizedBox(height:16),
      const Text('1. Merchant API keys',style:TextStyle(fontSize:18,fontWeight:FontWeight.w800)),
      const SizedBox(height:8),const Text('Get your key pair from Razorpay Dashboard → Account & Settings → API Keys. Start in Test Mode. Secrets are encrypted on the server and are never sent back to this screen.'),const SizedBox(height:16),
      TextField(controller:keyId,enabled:!busy&&!loading,autocorrect:false,decoration:const InputDecoration(labelText:'Key ID',hintText:'rzp_test_… or rzp_live_…')),const SizedBox(height:14),
      TextField(controller:keySecret,enabled:!busy&&!loading,obscureText:true,autocorrect:false,enableSuggestions:false,decoration:InputDecoration(labelText:'Key secret',helperText:details['hasKeySecret']==true?'Saved securely. Leave blank to keep it for the same key ID.':null)),const SizedBox(height:14),
      TextField(controller:webhookSecret,enabled:!busy&&!loading,obscureText:true,autocorrect:false,enableSuggestions:false,decoration:InputDecoration(labelText:'Webhook secret (16+ characters)',helperText:details['hasWebhookSecret']==true?'Saved securely. Leave blank to keep it.':'Choose a secret and use the same value in Razorpay.')),const SizedBox(height:14),
      TextField(controller:cycles,enabled:!busy&&!loading,keyboardType:TextInputType.number,decoration:const InputDecoration(labelText:'Maximum renewal cycles',helperText:'1–120; checkout applies the package duration cap.')),
      const SizedBox(height:20),
      if(error!=null)Padding(padding:const EdgeInsets.only(bottom:14),child:Text(error!,style:TextStyle(color:theme.colorScheme.error))),
      FilledButton.icon(onPressed:busy||loading?null:_save,icon:busy?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.verified_user_outlined),label:Text(busy?'Verifying…':'Verify & save keys')),
      const SizedBox(height:24),const Text('2. Configure the Razorpay webhook',style:TextStyle(fontSize:18,fontWeight:FontWeight.w800)),const SizedBox(height:8),
      const Text('Add this URL in Razorpay Dashboard → Webhooks, using the same webhook secret. Saving keys checks the API key pair; it does not confirm webhook delivery.'),
      const SizedBox(height:12),SelectableText('${details['webhookUrl']??'Load setup to get your backend URL'}'),
      TextButton.icon(onPressed:details['webhookUrl']==null?null:()async{await Clipboard.setData(ClipboardData(text:'${details['webhookUrl']}'));if(context.mounted)showAppMessage(context,'Webhook URL copied.');},icon:const Icon(Icons.copy_outlined),label:const Text('Copy webhook URL')),
      const Text('Enable payment.captured, payment.failed, subscription.charged and subscription lifecycle events, plus refund.processed. Keep the WhatsApp webhook unchanged. Enable automatic capture in Razorpay. Subscriptions must be enabled on your merchant account.'),
      const SizedBox(height:20),const Text('3. Test before going live',style:TextStyle(fontSize:18,fontWeight:FontWeight.w800)),const SizedBox(height:8),
      const Text('Use Test Mode checkout to confirm a paid package activates once, then test AutoPay and cancellation. Test and Live use separate webhooks. Changing merchant accounts is blocked while unresolved checkouts or AutoPay agreements exist.'),
    ]));
  }
}
