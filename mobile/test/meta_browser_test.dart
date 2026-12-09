import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:greetsync_mobile/core/meta_browser.dart';

void main() {
  const url = 'https://backend.example/meta/embedded-signup/start#token=fixture';
  test('web on every host opens a browser without invoking a native channel', () async {
    for (final host in TargetPlatform.values) {
      var launches = 0;
      final result = await openMetaSignupBrowser(url, isWeb: true, platform: host,
        nativeOpen: (_) => throw StateError('Native browser must not run on web'),
        browserOpen: (uri, web) async { launches++; expect(web, isTrue); expect(uri.toString(), url); return true; });
      expect(result, isTrue); expect(launches, 1);
    }
  });
  test('Android uses native Chrome when successful and falls back on false or missing plugin', () async {
    expect(await openMetaSignupBrowser(url,isWeb:false,platform:TargetPlatform.android,
      nativeOpen: (_) async => true, browserOpen: (_,__) => throw StateError('Unexpected fallback')),isTrue);
    for (final native in <Future<bool?> Function(String)>[
      (_) async => false, (_) async => null,
      (_) async => throw MissingPluginException(),
      (_) async => throw PlatformException(code:'NO_CHROME'),
    ]) {
      var calls=0;
      expect(await openMetaSignupBrowser(url,isWeb:false,platform:TargetPlatform.android,
        nativeOpen:native,browserOpen:(_,web) async {calls++;expect(web,isFalse);return true;}),isTrue);
      expect(calls,1);
    }
  });
  test('desktop skips Android and blocked browser launch is reported as false', () async {
    expect(await openMetaSignupBrowser(url,isWeb:false,platform:TargetPlatform.windows,
      nativeOpen: (_) => throw StateError('Android-only channel'),browserOpen:(_,__) async => false),isFalse);
  });
  test('unsafe signup links never launch', () async {
    for(final raw in ['javascript:alert(1)','http://backend.example/start','file:///tmp/test','https://user:secret@backend.example/start']) {
      expect(await openMetaSignupBrowser(raw,isWeb:true,browserOpen:(_,__)=>throw StateError('Unsafe URL')),isFalse);
    }
  });
}
