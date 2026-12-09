import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import '../lib/widgets/admin_ui.dart';
import '../lib/theme/business_theme.dart';
void main(){
  testWidgets('admin dashboard metric actions respond to taps', (tester)async{
    var contactsOpened=0,approvalsOpened=0;
    await tester.pumpWidget(MaterialApp(theme:buildBusinessTheme(accent:Colors.purple),home:Scaffold(
      body:SingleChildScrollView(child:AdminMetrics({'Contacts':120,'Pending approvals':3},actions:{
        'Contacts':()=>contactsOpened++,'Pending approvals':()=>approvalsOpened++,
      })),
    )));
    await tester.tap(find.text('Contacts'));await tester.pump();expect(contactsOpened,1);
    await tester.tap(find.text('Pending approvals'));await tester.pump();expect(approvalsOpened,1);
    expect(tester.takeException(),isNull);
  });
}
