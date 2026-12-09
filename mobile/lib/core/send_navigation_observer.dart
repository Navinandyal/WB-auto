import 'package:flutter/material.dart';

/// Tracks the composer route independently of the tab underneath it.
/// Returning/back/cancel removes the highlight; child composer pages keep it.
class SendNavigationObserver extends NavigatorObserver {
  SendNavigationObserver(this.onChanged);
  final ValueChanged<bool> onChanged;
  final List<Route<dynamic>> _routes = [];
  void _notify() => onChanged(_routes.any((route) => route.settings.name == '/send-message'));
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) { _routes.add(route); _notify(); }
  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) { _routes.remove(route); _notify(); }
  @override
  void didRemove(Route<dynamic> route, Route<dynamic>? previousRoute) { _routes.remove(route); _notify(); }
  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) {
    final index = oldRoute == null ? -1 : _routes.indexOf(oldRoute);
    if (index >= 0) {
      if (newRoute == null) { _routes.removeAt(index); } else { _routes[index] = newRoute; }
    } else if (newRoute != null) { _routes.add(newRoute); }
    _notify();
  }
}
