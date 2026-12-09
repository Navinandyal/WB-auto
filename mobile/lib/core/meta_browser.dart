import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

/// The web build must never evaluate dart:io Platform or an Android channel.
/// Keep the launch in the button's user gesture so browsers can open its tab.
Future<bool> openMetaSignupBrowser(
  String raw, {
  bool? isWeb,
  TargetPlatform? platform,
  Future<bool?> Function(String)? nativeOpen,
  Future<bool> Function(Uri, bool)? browserOpen,
}) async {
  final uri = Uri.tryParse(raw);
  if (uri == null || uri.scheme != 'https' || uri.host.isEmpty || uri.userInfo.isNotEmpty) return false;
  final web = isWeb ?? kIsWeb;
  if (!web && (platform ?? defaultTargetPlatform) == TargetPlatform.android) {
    try {
      final opened = await (nativeOpen ?? _openAndroidChrome)(raw);
      if (opened == true) return true;
    } on PlatformException {
      // Chrome unavailable: fall back to the platform's default browser.
    } on MissingPluginException {
      // Desktop/test hosts do not have the Android browser channel.
    }
  }
  return (browserOpen ?? _openBrowser)(uri, web);
}

Future<bool?> _openAndroidChrome(String raw) =>
    const MethodChannel('wishflow/browser').invokeMethod<bool>('openChrome', {'url': raw});

Future<bool> _openBrowser(Uri uri, bool web) => launchUrl(
  uri,
  mode: web ? LaunchMode.platformDefault : LaunchMode.externalApplication,
  webOnlyWindowName: '_blank',
);
