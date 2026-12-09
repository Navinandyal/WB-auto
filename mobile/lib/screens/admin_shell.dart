import 'payment_screen.dart';
import 'razorpay_setup_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/providers.dart';
import '../widgets/admin_ui.dart';
import 'admin_dashboard_screen.dart';
import 'admin_businesses_screen.dart';
import 'admin_platform_lists.dart';
import 'admin_reports_screen.dart';
import 'admin_packages_screen.dart';
import 'admin_settings_screen.dart';
import 'admin_configuration_screen.dart';
import 'notifications_screen.dart';
import 'profile_screen.dart';

class AdminShell extends ConsumerStatefulWidget {
  const AdminShell({super.key});
  @override
  ConsumerState<AdminShell> createState()=>_AdminShellState();
}
class _AdminShellState extends ConsumerState<AdminShell> {
  int index=0;
  final selection=ValueNotifier<int>(0);
  final navigator=GlobalKey<NavigatorState>();
  Widget _page(int page)=>switch(page){
    0=>AdminDashboardScreen(onNavigate:_select),
    1=>const AdminBusinessesScreen(),
    2=>const AdminTemplatesScreen(),
    3=>const AdminPackagesScreen(),
    _=>const _AdminMoreScreen(),
  };
  void _select(int value){
    navigator.currentState?.popUntil((route)=>route.isFirst);
    setState(()=>index=value); selection.value=value;
  }
  @override
  void dispose(){selection.dispose();super.dispose();}
  @override
  Widget build(BuildContext context){
    final theme=Theme.of(context),scheme=Theme.of(context).colorScheme;
    final user=ref.watch(authProvider).user;
    return Theme(data:theme.copyWith(
      popupMenuTheme:PopupMenuThemeData(color:scheme.surface,surfaceTintColor:Colors.transparent,
        shape:RoundedRectangleBorder(borderRadius:BorderRadius.circular(18))),
      navigationBarTheme:NavigationBarThemeData(backgroundColor:scheme.surface,
        indicatorColor:scheme.primary.withOpacity(.13),height:76),
      iconTheme:IconThemeData(color:scheme.primary),
      cardTheme:theme.cardTheme.copyWith(color:scheme.surface,shape:RoundedRectangleBorder(
        borderRadius:BorderRadius.circular(20),side:BorderSide(color:scheme.primary.withOpacity(.12)))),
      tabBarTheme:theme.tabBarTheme.copyWith(labelColor:scheme.primary,unselectedLabelColor:scheme.onSurfaceVariant,indicatorColor:scheme.primary,
        dividerColor:Colors.transparent,indicatorSize:TabBarIndicatorSize.tab,
        indicator:BoxDecoration(color:scheme.primary.withOpacity(.10),borderRadius:BorderRadius.circular(12))),
    ),child:PopScope(canPop:false,onPopInvokedWithResult:(didPop,result)async{
      if(didPop)return;
      if(await navigator.currentState?.maybePop()==true)return;
      if(index!=0)_select(0);
    },child:Scaffold(
      appBar:AppBar(automaticallyImplyLeading:false,title:Row(children:[
        Image.asset('assets/images/greetsync_logo.png',height:34,width:34),const SizedBox(width:10),
        Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          const Text('GreetSync',style:TextStyle(fontWeight:FontWeight.w900,fontSize:21)),
          Text('ADMIN CONSOLE',style:TextStyle(fontWeight:FontWeight.w700,fontSize:9,letterSpacing:1.7,color:scheme.primary)),
        ])),
      ]),actions:[
        IconButton(tooltip:'Notifications',onPressed:()=>navigator.currentState?.push(MaterialPageRoute(builder:(_)=>const NotificationsScreen())),icon:const Icon(Icons.notifications_none_rounded)),
        PopupMenuButton<String>(tooltip:'Admin account',color:scheme.surface,
          onSelected:(value)async{
            if(value=='profile'){navigator.currentState?.push(MaterialPageRoute(builder:(_)=>const ProfileScreen()));}
            if(value=='logout' && await adminConfirm(context,'Log out?','End this administrator session?') && mounted){
              await ref.read(authProvider.notifier).signOut();
            }
          },
          itemBuilder:(_)=>[
            PopupMenuItem(value:'profile',child:ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(Icons.person_outline_rounded,color:scheme.primary),title:const Text('Admin Profile'))),
            const PopupMenuDivider(),
            PopupMenuItem(value:'logout',child:ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(Icons.logout_rounded,color:scheme.primary),title:Text('Log out',style:TextStyle(color:scheme.primary)))),
          ],
          child:Padding(padding:const EdgeInsets.only(right:16,left:8),child:CircleAvatar(radius:19,
            backgroundColor:scheme.primary.withOpacity(.12),foregroundColor:scheme.primary,
            child:Text(user?.name.isNotEmpty==true?user!.name[0].toUpperCase():'A',style:const TextStyle(fontWeight:FontWeight.w900)))),
        ),
      ]),
      body:SafeArea(bottom:false,child:Navigator(key:navigator,onGenerateRoute:(_)=>MaterialPageRoute(builder:(_)=>ValueListenableBuilder<int>(
        valueListenable:selection,builder:(_,value,__)=>_page(value))))),
      bottomNavigationBar:NavigationBar(selectedIndex:index,onDestinationSelected:_select,destinations:const[
        NavigationDestination(icon:Icon(Icons.home_outlined),selectedIcon:Icon(Icons.home_rounded),label:'Home'),
        NavigationDestination(icon:Icon(Icons.business_outlined),selectedIcon:Icon(Icons.business_rounded),label:'Business'),
        NavigationDestination(icon:Icon(Icons.description_outlined),selectedIcon:Icon(Icons.description_rounded),label:'Template'),
        NavigationDestination(icon:Icon(Icons.workspace_premium_outlined),selectedIcon:Icon(Icons.workspace_premium_rounded),label:'Packages'),
        NavigationDestination(icon:Icon(Icons.more_horiz_rounded),selectedIcon:Icon(Icons.more_horiz_rounded),label:'More'),
      ]),
    )));
  }
}

class _AdminMoreScreen extends StatelessWidget {
  const _AdminMoreScreen();
  @override
  Widget build(BuildContext context){
    final accent=Theme.of(context).colorScheme.primary;
    final destinations=<(String,String,IconData,Widget)>[
      ('Scheduled messages','Day-wise totals, recipient results and previews',Icons.schedule_send_outlined,const AdminAutomationsScreen()),
      ('Contacts','Find contacts across your businesses',Icons.people_outline_rounded,const AdminContactsScreen()),
      ('Razorpay setup','Configure merchant keys and the payment webhook',Icons.account_balance_outlined,const RazorpaySetupScreen()),
      ('Payments','Online payments, reconciliation and AutoPay controls',Icons.payments_outlined,const PaymentScreen(admin:true)),
      ('Reports','Business performance and message usage',Icons.bar_chart_rounded,const AdminReportsScreen()),
      ('Configuration','Meta, WhatsApp and platform connections',Icons.tune_rounded,const AdminConfigurationScreen()),
    ];
    return ListView(padding:const EdgeInsets.all(18),children:[
      const AdminHeader('More','Platform tools and preferences, organised in one place.',icon:Icons.more_horiz_rounded),
      ...destinations.map((item)=>Card(margin:const EdgeInsets.only(bottom:12),child:ListTile(
        contentPadding:const EdgeInsets.symmetric(horizontal:18,vertical:12),
        leading:Container(padding:const EdgeInsets.all(11),decoration:BoxDecoration(color:accent.withOpacity(.10),borderRadius:BorderRadius.circular(14)),child:Icon(item.$3,color:accent)),
        title:Text(item.$1,style:const TextStyle(fontWeight:FontWeight.w800)),subtitle:Padding(padding:const EdgeInsets.only(top:5),child:Text(item.$2,style:const TextStyle(fontSize:12))),
        trailing:Icon(Icons.chevron_right_rounded,color:accent),
        onTap:()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>(item.$4 is PaymentScreen||item.$4 is RazorpaySetupScreen)?item.$4:Scaffold(appBar:AppBar(title:Text(item.$1)),body:item.$4))),
      ))),
      const AdminSettingsScreen(embedded:true),
    ]);
  }
}
