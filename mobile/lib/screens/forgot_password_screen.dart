import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/api_client.dart';
import '../providers/providers.dart';

class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key, this.initialIdentifier = ''});
  final String initialIdentifier;
  @override
  ConsumerState<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}
class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _form=GlobalKey<FormState>();
  late final _mobile=TextEditingController(text:widget.initialIdentifier);
  final _temporary=TextEditingController(),_password=TextEditingController(),_confirm=TextEditingController();
  bool _busy=false;
  void _toast(String message)=>ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(message)));
  @override
  void dispose(){_mobile.dispose();_temporary.dispose();_password.dispose();_confirm.dispose();super.dispose();}
  Future<void> _reset() async {
    if(_busy||!(_form.currentState?.validate()??false))return;
    setState(()=>_busy=true);
    try {
      await ref.read(apiClientProvider).post('/api/auth/forgot-password/reset',data:{'mobile':_mobile.text.trim(),'temporaryPassword':_temporary.text.trim(),'newPassword':_password.text});
      if(!mounted)return;
      _toast('Password changed successfully. Sign in with your new password.');
      Navigator.of(context).pop(_mobile.text.trim());
    }catch(e){if(mounted)_toast(e is ApiException?e.message:'Password reset could not finish. Try again.');}
    finally{if(mounted)setState(()=>_busy=false);}
  }
  @override
  Widget build(BuildContext context)=>Scaffold(
    appBar:AppBar(title:const Text('Forgot Password')),
    body:Center(child:SingleChildScrollView(padding:const EdgeInsets.all(24),child:ConstrainedBox(
      constraints:const BoxConstraints(maxWidth:480),child:Card(child:Padding(padding:const EdgeInsets.all(24),child:Form(key:_form,child:Column(mainAxisSize:MainAxisSize.min,children:[
        const Icon(Icons.lock_reset,size:48),const SizedBox(height:16),
        const Text('Reset your password',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
        const Text('Contact your administrator to verify your identity and receive a temporary password. It expires after 20 minutes and works once, only on this screen.'),
        TextButton(onPressed:()=>_toast('Contact your administrator. After identity verification, ask for a one-time temporary password.'),child:const Text('How do I get a temporary password?')),
        TextFormField(controller:_mobile,keyboardType:TextInputType.phone,decoration:const InputDecoration(labelText:'Registered mobile number'),validator:(v)=>(v??'').trim().isEmpty?'Enter your registered mobile number':null),const SizedBox(height:12),
        TextFormField(controller:_temporary,obscureText:true,enableSuggestions:false,autocorrect:false,decoration:const InputDecoration(labelText:'Temporary password from administrator'),validator:(v)=>(v??'').trim().isEmpty?'Enter the temporary password':null),const SizedBox(height:12),
        TextFormField(controller:_password,obscureText:true,enableSuggestions:false,autocorrect:false,decoration:const InputDecoration(labelText:'New password'),validator:(v)=>(v??'').length<8?'Use at least 8 characters':null),const SizedBox(height:12),
        TextFormField(controller:_confirm,obscureText:true,enableSuggestions:false,autocorrect:false,decoration:const InputDecoration(labelText:'Confirm new password'),validator:(v)=>v!=_password.text?'Passwords do not match':null),const SizedBox(height:24),
        FilledButton(onPressed:_busy?null:_reset,child:Text(_busy?'Resetting…':'Set new password')),
      ]))))))));
}
