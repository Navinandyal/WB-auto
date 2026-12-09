import 'razorpay_setup_screen.dart';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/app_config.dart';
import '../providers/providers.dart';
import '../widgets/common.dart';

class PaymentScreen extends ConsumerStatefulWidget {
  const PaymentScreen({super.key,this.package,this.admin=false});
  final Map<String,dynamic>? package;
  final bool admin;
  @override
  ConsumerState<PaymentScreen> createState()=>_PaymentScreenState();
}
class _PaymentScreenState extends ConsumerState<PaymentScreen> with WidgetsBindingObserver {
  bool autoPay=false,consent=false,busy=false,loading=true,moreLoading=false;
  Map<String,dynamic> gateway={};
  List<Map<String,dynamic>> records=[];
  String? error,checkoutId,checkoutUrl,nextCursor;
  String requestId='pay_${DateTime.now().microsecondsSinceEpoch}_${Random.secure().nextInt(1<<30)}';
  String get endpoint=>widget.admin?'/api/admin/payments':'/api/billing/payments';
  String _money(dynamic value)=>NumberFormat.currency(locale:'en_IN',symbol:'₹',decimalDigits:2).format((num.tryParse('$value')??0)/100);
  String _date(dynamic value){final d=DateTime.tryParse('$value');return d==null?'—':DateFormat('dd MMM yyyy').format(d.toLocal());}
  @override
  void initState(){super.initState();WidgetsBinding.instance.addObserver(this);_load();}
  @override
  void dispose(){WidgetsBinding.instance.removeObserver(this);super.dispose();}
  @override
  void didChangeAppLifecycleState(AppLifecycleState state){
    if(state==AppLifecycleState.resumed&&checkoutId!=null&&!busy)_action(checkoutId!,'reconcile');
  }
  void _invalidateAccess(){
    if(!mounted)return;
    ref.invalidate(billingProvider);ref.invalidate(accountStatusProvider);ref.invalidate(dashboardProvider);
    if(widget.admin){ref.invalidate(adminSubscriptionsProvider);ref.invalidate(adminOverviewProvider);}
  }
  Future<void> _load({bool append=false})async{
    if(!mounted||(append&&nextCursor==null))return;
    if(mounted)setState((){if(append){moreLoading=true;}else{loading=true;}error=null;});
    try{
      final api=ref.read(apiClientProvider);
      final result=await Future.wait([api.get('/api/billing/gateway'),api.get(endpoint,query:{if(append)'before':nextCursor})]);
      if(!mounted)return;
      final page=result[1] as Map;
      final rows=(page['items'] as List).whereType<Map>().map((row)=>row.cast<String,dynamic>()).toList();
      setState((){gateway=(result[0] as Map).cast<String,dynamic>();records=append?[...records,...rows]:rows;nextCursor=page['nextCursor']?.toString();});
    }catch(e){if(mounted)setState(()=>error='$e');}
    finally{if(mounted)setState((){loading=false;moreLoading=false;});}
  }
  Future<void> _openCheckout()async{
    if(checkoutUrl==null)return;
    final uri=Uri.tryParse(checkoutUrl!),base=Uri.tryParse(AppConfig.apiBaseUrl);
    if(uri==null||base==null||uri.origin!=base.origin||uri.userInfo.isNotEmpty||
        (uri.scheme!='https'&&!(kDebugMode&&['localhost','127.0.0.1'].contains(uri.host)))){
      if(mounted)showAppMessage(context,'Invalid secure checkout URL.',error:true);return;
    }
    try{
      final opened=await launchUrl(uri,mode:LaunchMode.externalApplication,webOnlyWindowName:'_blank');
      if(!opened&&mounted)showAppMessage(context,'Tap Open secure checkout to continue.',error:true);
    }catch(e){if(mounted)showAppMessage(context,'Tap Open secure checkout to continue.',error:true);}
  }
  Future<void> _start([Map<String,dynamic>? resume])async{
    if(busy)return;
    final pkg=widget.package;
    if(pkg==null&&resume==null)return;
    setState(()=>busy=true);
    try{
      final result=(await ref.read(apiClientProvider).post('/api/billing/checkout',data:{
        'packageId':resume?['package_id']??pkg!['id'],
        'kind':resume?['kind']??(autoPay?'AUTOPAY':'ONCE'),
        'requestId':resume==null?requestId:'pay_${DateTime.now().microsecondsSinceEpoch}_${Random.secure().nextInt(1<<30)}','autoPayConsent':resume?['kind']=='AUTOPAY'||(autoPay&&consent),
      })) as Map;
      if(!mounted)return;
      setState((){checkoutId='${result['checkoutId']}';checkoutUrl='${result['checkoutUrl']}';});
      await _openCheckout();await _load();
    }catch(e){if(mounted)showAppMessage(context,'$e',error:true);await _load();}
    finally{if(mounted)setState(()=>busy=false);}
  }
  Future<void> _action(String id,String action,{String? providerId,bool recurring=true})async{
    if(busy)return;
    if(action=='cancel'){
      final yes=await showDialog<bool>(context:context,builder:(context)=>AlertDialog(title:Text(recurring?'Stop future payments?':'Close checkout?'),
        content:Text(recurring?'AutoPay will stop after cancellation is confirmed. Your already paid package remains valid until its end date.':'Close this unpaid checkout? This does not refund or reverse a bank payment already made; check payment status if money was deducted.'),actions:[
          TextButton(onPressed:()=>Navigator.pop(context,false),child:Text(recurring?'Keep AutoPay':'Keep checkout')),
          FilledButton(onPressed:()=>Navigator.pop(context,true),child:Text(recurring?'Turn off':'Close checkout'))]));
      if(yes!=true||!mounted)return;
    }
    setState(()=>busy=true);
    try{
      final result=await ref.read(apiClientProvider).post('${widget.admin?'/api/admin/billing':'/api/billing'}/checkouts/$id/$action',data:{if(providerId!=null)'providerId':providerId});
      _invalidateAccess();
      if(mounted)showAppMessage(context,action=='cancel'?'${(result as Map)['message']}':'Payment status refreshed.');
      await _load();
    }catch(e){if(mounted)showAppMessage(context,'$e',error:true);}
    finally{if(mounted)setState(()=>busy=false);}
  }
  Future<void> _recover(Map<String,dynamic> record)async{
    final input=TextEditingController();
    final value=await showDialog<String>(context:context,builder:(context)=>AlertDialog(title:const Text('Recover a checkout'),
      content:Column(mainAxisSize:MainAxisSize.min,children:[
        const Text('Find the matching order/subscription in Razorpay using this GreetSync reference. The server verifies its ownership and amount.'),
        SelectableText('${record['id']}'),const SizedBox(height:12),
        TextField(controller:input,decoration:const InputDecoration(labelText:'Razorpay order_… or sub_… ID')),
      ]),actions:[TextButton(onPressed:()=>Navigator.pop(context),child:const Text('Cancel')),
        FilledButton(onPressed:()=>Navigator.pop(context,input.text.trim()),child:const Text('Verify & recover'))]));
    input.dispose();if(value!=null&&value.isNotEmpty&&mounted)await _action('${record['id']}','recover',providerId:value);
  }
  @override
  Widget build(BuildContext context){
    final pkg=widget.package;
    final accent=Theme.of(context).colorScheme.primary;
    return Scaffold(appBar:AppBar(title:Text(widget.admin?'Payment management':pkg==null?'Payments & AutoPay':'Secure checkout'),actions:[if(widget.admin)IconButton(tooltip:'Razorpay setup',icon:const Icon(Icons.account_balance_outlined),onPressed:()async{await Navigator.push(context,MaterialPageRoute(builder:(_)=>const RazorpaySetupScreen()));await _load();})]),
      body:RefreshIndicator(onRefresh:()=>_load(),child:ListView(physics:const AlwaysScrollableScrollPhysics(),padding:const EdgeInsets.all(18),children:[
        if(gateway['configured']!=true&&!loading)Card(child:Padding(padding:const EdgeInsets.all(20),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Icon(Icons.credit_card_off_outlined,color:accent,size:30),const SizedBox(height:12),
          Text(widget.admin?'Set up online payments':'Online checkout is not available yet',style:const TextStyle(fontSize:19,fontWeight:FontWeight.w800)),const SizedBox(height:8),
          Text(widget.admin?'Add and verify your Razorpay merchant keys to enable package payments.':'No payment has been taken. You can refresh availability or return to your package details.'),const SizedBox(height:12),
          if(widget.admin)FilledButton(onPressed:()async{await Navigator.push(context,MaterialPageRoute(builder:(_)=>const RazorpaySetupScreen()));await _load();},child:const Text('Set up Razorpay'))
          else OutlinedButton.icon(onPressed:()=>_load(),icon:const Icon(Icons.refresh_rounded),label:const Text('Refresh availability')),
        ]))),
        if(gateway['mode']=='test')const Padding(padding:EdgeInsets.only(bottom:12),child:Text('TEST MODE · No real money is collected',style:TextStyle(fontWeight:FontWeight.w800,color:Colors.orange))),
        if(pkg!=null)Padding(padding:const EdgeInsets.only(bottom:18),child:Wrap(spacing:8,runSpacing:8,children:[
          Chip(avatar:Icon(Icons.check_circle_outline_rounded,size:17,color:accent),label:const Text('1 · Package')),
          Chip(avatar:Icon(Icons.lock_outline_rounded,size:17,color:accent),label:const Text('2 · Secure payment')),
          Chip(avatar:Icon(Icons.verified_outlined,size:17,color:accent),label:const Text('3 · Automatic activation')),
        ])),
        if(pkg!=null)Card(child:Padding(padding:const EdgeInsets.all(20),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Icon(Icons.verified_user_outlined,color:accent,size:34),const SizedBox(height:12),
          Text('${pkg['name']}',style:const TextStyle(fontSize:23,fontWeight:FontWeight.w900)),const SizedBox(height:8),
          Text(_money(pkg['pricePaise']),style:TextStyle(fontSize:30,fontWeight:FontWeight.w900,color:accent)),
          Text(pkg['packageType']=='MESSAGE_ADDON'?'Message credits expire with the current base package. Credits activate after verified payment.':'Valid for ${pkg['durationMonths']} month(s). Package activates after verified payment.',style:const TextStyle(height:1.5)),
          const SizedBox(height:20),
          const Text('Choose how to pay',style:TextStyle(fontWeight:FontWeight.w800,fontSize:16)),const SizedBox(height:12),
          if(pkg['packageType']!='MESSAGE_ADDON')SegmentedButton<bool>(segments:const[
            ButtonSegment(value:false,icon:Icon(Icons.credit_card_outlined),label:Text('Pay once')),
            ButtonSegment(value:true,icon:Icon(Icons.autorenew_rounded),label:Text('AutoPay')),
          ],selected:{autoPay},onSelectionChanged:busy||checkoutId!=null?null:(values)=>setState((){autoPay=values.first;consent=false;requestId='pay_${DateTime.now().microsecondsSinceEpoch}_${Random.secure().nextInt(1<<30)}';})),
          const SizedBox(height:12),Text(autoPay?'Renew automatically after mandate approval. Turn off future payments at any time.':'A single payment. No automatic renewal.',style:const TextStyle(height:1.5)),
          if(autoPay)CheckboxListTile(contentPadding:EdgeInsets.zero,value:consent,onChanged:busy||checkoutId!=null?null:(value)=>setState(()=>consent=value==true),
            title:Text('I authorize ${_money(pkg['pricePaise'])} every ${pkg['durationMonths']} month(s), for up to ${min((gateway['cycles'] as num? ?? 12).toInt(),max(1,96~/(int.tryParse('${pkg['durationMonths']}')??1)))} cycles. Razorpay will ask me to approve the mandate.'),
            subtitle:const Text('If your same base package is already active, recurring charges start at the end of its paid period.')),
          const SizedBox(height:14),
          if(checkoutUrl==null&&gateway['configured']==true)FilledButton.icon(onPressed:busy||gateway['configured']!=true||(autoPay&&!consent)?null:()=>_start(),
            icon:busy?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.lock_outline_rounded),
            label:Text(busy?'Preparing checkout…':autoPay?'Enable AutoPay':'Pay securely')),
          if(checkoutUrl!=null)...[
            FilledButton.icon(onPressed:busy?null:_openCheckout,icon:const Icon(Icons.open_in_new_rounded),label:const Text('Open secure checkout')),
            TextButton(onPressed:busy?null:()=>_action(checkoutId!,'reconcile'),child:const Text('I have paid — refresh status')),
            const Text('Complete Razorpay checkout, then return here. Only a confirmed payment activates your package.',style:TextStyle(fontSize:12,height:1.5)),
          ],
        ]))),
        const SizedBox(height:18),const Text('Payment history & AutoPay',style:TextStyle(fontSize:20,fontWeight:FontWeight.w900)),const SizedBox(height:12),
        if(loading)const LinearProgressIndicator(),
        if(error!=null)ErrorState(error!,onRetry:()=>_load()),
        if(!loading&&records.isEmpty)const Padding(padding:EdgeInsets.all(24),child:Text('No online payments yet.')),
        ...records.map((record){
          final details=(record['snapshot'] as Map? ?? {}),payments=(record['payments'] as List? ?? const []).whereType<Map>();
          final state='${record['status']}',recurring=record['kind']=='AUTOPAY';
          final stateColor=['PAID','ACTIVE','AUTHENTICATED'].contains(state)?Colors.green.shade700:['UNCERTAIN','HALTED'].contains(state)?Theme.of(context).colorScheme.error:accent;
          return Card(margin:const EdgeInsets.only(bottom:12),child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
            Row(children:[Icon(recurring?Icons.autorenew_rounded:Icons.receipt_long_outlined,color:accent),const SizedBox(width:10),
              Expanded(child:Text('${details['name']??'Package'}',style:const TextStyle(fontWeight:FontWeight.w900))),Text(_money(details['pricePaise']))]),
            const SizedBox(height:10),Wrap(spacing:8,crossAxisAlignment:WrapCrossAlignment.center,children:[
              Container(padding:const EdgeInsets.symmetric(horizontal:10,vertical:5),decoration:BoxDecoration(color:stateColor.withOpacity(.10),borderRadius:BorderRadius.circular(10)),child:Text(state.replaceAll('_',' '),style:TextStyle(fontSize:11,fontWeight:FontWeight.w800,color:stateColor))),
              Text('${recurring?'AutoPay':'Pay once'} · ${_date(record['created_at'])}',style:const TextStyle(fontSize:12)),
            ]),
            if(widget.admin)Text('${record['business_name']??''} · ${record['owner_name']??''}',style:const TextStyle(fontWeight:FontWeight.w700)),
            const SizedBox(height:8),SelectableText('Reference: ${record['id']}',style:const TextStyle(fontSize:10)),
            if(record['last_error']!=null)Text('${record['last_error']}',style:TextStyle(color:Theme.of(context).colorScheme.error)),
            ...payments.map((payment)=>Padding(padding:const EdgeInsets.only(top:10),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
              Text('${_money(payment['amount_paise'])} · ${payment['status']}',style:const TextStyle(fontWeight:FontWeight.w700)),
              SelectableText('${payment['payment_id']}',style:const TextStyle(fontSize:11)),
              if(payment['cycle_end']!=null)Text('${_date(payment['cycle_start'])} – ${_date(payment['cycle_end'])}',style:const TextStyle(fontSize:11)),
            ]))),
            Wrap(spacing:8,children:[
              if(!widget.admin&&state=='READY')TextButton(onPressed:busy?null:()=>_start({...record,'package_id':record['package_id']??details['id']}),child:const Text('Resume checkout')),
              TextButton(onPressed:busy?null:()=>_action('${record['id']}','reconcile'),child:const Text('Refresh status')),
              if(recurring&&!['CANCELLED','COMPLETED','EXPIRED'].contains(state))TextButton(onPressed:busy?null:()=>_action('${record['id']}','cancel'),child:const Text('Turn off AutoPay')),
              if(!recurring&&state=='READY')TextButton(onPressed:busy?null:()=>_action('${record['id']}','cancel',recurring:false),child:const Text('Close checkout')),
              if(widget.admin&&['UNCERTAIN','CREATING'].contains(state))TextButton(onPressed:busy?null:()=>_recover(record),child:const Text('Recover checkout')),
            ]),
          ])));
        }),
        if(nextCursor!=null)TextButton.icon(onPressed:moreLoading?null:()=>_load(append:true),icon:const Icon(Icons.add_rounded),label:Text(moreLoading?'Loading…':'50 more payments')),
      ])),
    );
  }
}
