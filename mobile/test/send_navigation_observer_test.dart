import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import '../lib/core/send_navigation_observer.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  MaterialPageRoute<void> route(String name) => MaterialPageRoute<void>(
    settings: RouteSettings(name: name), builder: (_) => const SizedBox(),
  );
  test('send selection follows composer, child navigation and back', () {
    final values = <bool>[];
    final observer = SendNavigationObserver(values.add);
    final root = route('/'); final compose = route('/send-message'); final preview = route('/preview');
    observer.didPush(root, null); expect(values.last, false);
    observer.didPush(compose, root); expect(values.last, true);
    observer.didPush(preview, compose); expect(values.last, true);
    observer.didPop(preview, compose); expect(values.last, true);
    observer.didPop(compose, root); expect(values.last, false);
  });
  test('switching tabs or replacing a composer clears its selection', () {
    final values = <bool>[];
    final observer = SendNavigationObserver(values.add);
    final root = route('/'); final compose = route('/send-message');
    observer.didPush(root, null); observer.didPush(compose, root);
    observer.didRemove(compose, root); expect(values.last, false);
    observer.didPush(compose, root);
    observer.didReplace(oldRoute: compose, newRoute: route('/details'));
    expect(values.last, false);
  });
}
