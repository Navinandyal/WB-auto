import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../lib/providers/providers.dart';
import 'auth_provider_test.dart' show LoginFixtureApi, waitForRestore;

class HistoryFixtureApi extends LoginFixtureApi {
  int feedCalls = 0;
  Completer<void>? pageGate;
  @override
  Future<dynamic> get(String path, {Map<String,dynamic>? query}) async {
    if (path == '/api/automation-summary') return {'total':123,'sent':82,'failed':41,'queued':0,'pending':0,'other':0};
    if (path != '/api/automations/feed') return super.get(path, query: query);
    feedCalls++;
    final before = query?['before'] as int?;
    final status = query?['status'] ?? 'ALL';
    final all = List.generate(123, (i) => {'id':owner*1000+123-i, 'status':i%3==0?'FAILED':'SENT'})
      .where((r) => (before == null || (r['id'] as int)<before) && (status=='ALL'||r['status']==status)).toList();
    final items = all.take(50).toList();
    if (before != null && pageGate != null) { final gate = pageGate!; pageGate = null; await gate.future; }
    return {'items':items,'nextCursor':all.length>50?items.last['id']:null};
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));
  test('history starts at 50, appends 50 and stops at the end', () async {
    final api = HistoryFixtureApi();
    final container = ProviderContainer(overrides:[apiClientProvider.overrideWithValue(api)]);
    addTearDown(container.dispose);
    await waitForRestore(container);
    await container.read(authProvider.notifier).signIn(mobile:'+919111111111',password:'fixture');
    expect((await container.read(automationsProvider.future)).length,50);
    await container.read(automationsProvider.notifier).loadMore();
    expect(container.read(automationsProvider).requireValue.length,100);
    await container.read(automationsProvider.notifier).loadMore();
    final rows=container.read(automationsProvider).requireValue;
    expect(rows.length,123);expect(rows.map((r)=>r.id).toSet().length,123);
    expect(container.read(automationsProvider.notifier).hasMore,false);
    final calls=api.feedCalls;
    await container.read(automationsProvider.notifier).loadMore();expect(api.feedCalls,calls);
  });
  test('a filter change ignores an older in-flight page and retains complete totals', () async {
    final api = HistoryFixtureApi();
    final container = ProviderContainer(overrides:[apiClientProvider.overrideWithValue(api)]);
    addTearDown(container.dispose);
    await waitForRestore(container);
    await container.read(authProvider.notifier).signIn(mobile:'+919111111111',password:'fixture');
    await container.read(automationsProvider.future);
    final gate=Completer<void>();api.pageGate=gate;
    final previousPage=container.read(automationsProvider.notifier).loadMore();
    container.read(automationFilterProvider.notifier).state='FAILED';
    final failed=await container.read(automationsProvider.future);
    expect(failed.length,41);expect(failed.every((r)=>r.status=='FAILED'),true);
    gate.complete();await previousPage;
    expect(container.read(automationsProvider).requireValue.length,41);
    expect(container.read(automationsProvider.notifier).hasMore,false);
    expect((await container.read(automationSummaryProvider.future))['total'],123);
  });
}
