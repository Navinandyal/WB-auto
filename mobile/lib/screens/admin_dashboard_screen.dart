import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../providers/providers.dart';
import '../widgets/admin_ui.dart';
import '../widgets/common.dart';
import 'admin_platform_lists.dart';
import 'admin_businesses_screen.dart';
import 'admin_packages_screen.dart';

final adminTodayProvider=FutureProvider.autoDispose<Map<String,dynamic>>((ref)async{
  ref.watch(authProvider);
  final today=DateFormat('yyyy-MM-dd').format(DateTime.now().toUtc().add(const Duration(hours:5,minutes:30)));
  return ((await ref.read(apiClientProvider).get('/api/admin/scheduled-messages',query:{'start':today,'end':today,'limit':1})) as Map).cast<String,dynamic>();
});

class AdminDashboardScreen extends ConsumerWidget {
  const AdminDashboardScreen({super.key,this.onNavigate});
  final ValueChanged<int>? onNavigate;
  @override
  Widget build(BuildContext context,WidgetRef ref){
    final overview=ref.watch(adminOverviewProvider),today=ref.watch(adminTodayProvider);
    final scheme=Theme.of(context).colorScheme;
    void messages([String status='ALL'])=>_open(context,AdminAutomationsScreen(initialRange:'Today',initialStatus:status),'Scheduled messages');
    return RefreshIndicator(onRefresh:()async{
      ref.invalidate(adminOverviewProvider);ref.invalidate(adminTodayProvider);
      await Future.wait([ref.read(adminOverviewProvider.future),ref.read(adminTodayProvider.future)]);
    },child:ListView(physics:const AlwaysScrollableScrollPhysics(),padding:const EdgeInsets.all(18),children:[
      overview.when(loading:()=>const LinearProgressIndicator(),error:(error,_)=>ErrorState(error,onRetry:()=>ref.invalidate(adminOverviewProvider)),data:(data)=>AdminMetrics({
        'Businesses':data.totalBusinesses,'Pending approvals':data.pendingApprovals,'Contacts':data.totalContacts,'Scheduled records':data.totalAutomations,
      },actions:{
        'Businesses':()=>onNavigate!=null?onNavigate!(1):_open(context,const AdminBusinessesScreen(),'Business'),
        'Pending approvals':()=>_open(context,const AdminBusinessesScreen(initialFilter:'PENDING_APPROVAL'),'Business approvals'),
        'Contacts':()=>_open(context,const AdminContactsScreen(),'Contacts'),
        'Scheduled records':()=>_open(context,const AdminAutomationsScreen(initialRange:'All time'),'Scheduled messages'),
      })),
      const SizedBox(height:20),
      today.when(loading:()=>const LinearProgressIndicator(),error:(error,_)=>ErrorState(error,onRetry:()=>ref.invalidate(adminTodayProvider)),data:(data){
        final summary=data['summary'] as Map;
        return AdminPanel(title:'Today’s messages',trailing:const Text('IST',style:TextStyle(color:adminMuted,fontSize:11)),children:[
          AdminMetrics({'Total':summary['total'],'Sent':summary['sent'],'Failed':summary['failed'],'Pending confirmation':summary['pending']??0},actions:{
            'Total':()=>messages(),'Sent':()=>messages('SENT'),'Failed':()=>messages('FAILED'),'Pending confirmation':()=>messages('PENDING'),
          }),const SizedBox(height:14),
          const Text('Sent counts confirmed sends, including delivered/read. Accepted requests remain pending confirmation.',style:TextStyle(color:adminMuted,fontSize:12,height:1.4)),
          const SizedBox(height:14),SizedBox(width:double.infinity,child:FilledButton.tonalIcon(onPressed:()=>messages(),icon:const Icon(Icons.schedule_send_rounded),label:const Text('Open message tracking'))),
        ]);
      }),
      AdminPanel(title:'Quick access',children:[
        ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.description_outlined,color:scheme.primary),title:const Text('Templates & suggestions'),subtitle:const Text('Preview business templates and shared suggestions'),trailing:const Icon(Icons.chevron_right_rounded),
          onTap:()=>onNavigate!=null?onNavigate!(2):_open(context,const AdminTemplatesScreen(),'Template')),
        const Divider(),ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.workspace_premium_outlined,color:scheme.primary),title:const Text('Package requests'),subtitle:const Text('Review owners before activation'),trailing:const Icon(Icons.chevron_right_rounded),
          onTap:()=>onNavigate!=null?onNavigate!(3):_open(context,const AdminPackagesScreen(),'Packages')),
      ]),
    ]));
  }
  void _open(BuildContext context,Widget screen,String title)=>Navigator.push(context,MaterialPageRoute(builder:(_)=>Scaffold(appBar:AppBar(title:Text(title)),body:screen)));
}
