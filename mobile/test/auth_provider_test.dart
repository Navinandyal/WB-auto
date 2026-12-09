import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:greetsync_mobile/core/api_client.dart';
import 'package:greetsync_mobile/providers/providers.dart';

class LoginFixtureApi extends ApiClient {
  LoginFixtureApi() : super(const FlutterSecureStorage());
  int owner = 0;
  bool rejectLogin = false;

  @override
  Future<dynamic> post(String path, {Object? data}) async {
    if (path == '/api/auth/logout') return {'success': true};
    if (path == '/api/auth/login') {
      if (rejectLogin) throw ApiException('Invalid credentials', statusCode: 401);
      final payload = data as Map;
      owner = payload['mobile'] == '+919111111111' ? 1 : 2;
      return {
        'accessToken': 'fixture-access-$owner',
        'refreshToken': 'fixture-refresh-$owner',
        'user': {'id': owner, 'uid': 'fixture-$owner', 'phone': payload['mobile'],
          'name': 'Business $owner', 'approvalStatus': 'ACTIVE'},
      };
    }
    throw StateError('Unexpected fixture POST $path');
  }

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    if (path == '/api/automations/feed') {
      return {'items': [{'id': owner * 100, 'ownerUserId': owner,
        'status': 'PENDING', 'templateName': 'Business $owner'}], 'nextCursor': null};
    }
    if (['/api/contacts','/api/contacts/audience','/api/automation-reminders',
      '/api/contact-groups','/api/template-suggestions','/api/admin/template-suggestions',
      '/api/whatsapp/templates','/api/wishflow/summary','/api/wishflow/history',
      '/api/notifications','/api/admin/users','/api/admin/packages',
      '/api/admin/subscriptions'].contains(path)) return <dynamic>[];
    return <String, dynamic>{};
  }
}

Future<void> waitForRestore(ProviderContainer container) async {
  container.read(authProvider);
  for (var i = 0; i < 100 && container.read(authProvider).loading; i++) {
    await Future<void>.delayed(Duration.zero);
  }
  expect(container.read(authProvider).loading, isFalse);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test('cold login succeeds without a circular dependency in an unread message feed', () async {
    final api = LoginFixtureApi();
    final container = ProviderContainer(overrides: [apiClientProvider.overrideWithValue(api)]);
    addTearDown(container.dispose);
    await waitForRestore(container);
    final success = await container.read(authProvider.notifier).signIn(
      mobile: '+919111111111', password: 'fixture-password');
    expect(success, isTrue);
    expect(container.read(authProvider).error, isNull);
    expect(container.read(authProvider).user?.id, 1);
    expect((await container.read(automationsProvider.future)).single.id, 100);
  });

  test('observed message feed refreshes across login, logout and another business without leaking rows', () async {
    final api = LoginFixtureApi();
    final container = ProviderContainer(overrides: [apiClientProvider.overrideWithValue(api)]);
    addTearDown(container.dispose);
    await waitForRestore(container);
    final subscription = container.listen(automationsProvider, (_, __) {});
    addTearDown(subscription.close);
    expect(await container.read(automationsProvider.future), isEmpty);
    expect(await container.read(authProvider.notifier).signIn(
      mobile: '+919111111111', password: 'fixture-password'), isTrue);
    expect((await container.read(automationsProvider.future)).map((a) => a.id), [100]);
    await container.read(authProvider.notifier).signOut();
    expect(container.read(authProvider).user, isNull);
    expect(await container.read(automationsProvider.future), isEmpty);
    expect(await container.read(authProvider.notifier).signIn(
      mobile: '+919222222222', password: 'fixture-password'), isTrue);
    expect(container.read(authProvider).error, isNull);
    expect((await container.read(automationsProvider.future)).map((a) => a.id), [200]);
  });

  test('invalid credentials remain an authentication error, not a provider error', () async {
    final api = LoginFixtureApi()..rejectLogin = true;
    final container = ProviderContainer(overrides: [apiClientProvider.overrideWithValue(api)]);
    addTearDown(container.dispose);
    await waitForRestore(container);
    expect(await container.read(authProvider.notifier).signIn(
      mobile: '+919111111111', password: 'wrong'), isFalse);
    expect(container.read(authProvider).user, isNull);
    expect(container.read(authProvider).error, 'Invalid credentials');
  });
}
