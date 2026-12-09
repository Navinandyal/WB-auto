const messageBodyLimit = 1024;

/// Count the personalized body, including spaces/newlines, in Unicode characters.
String personalizedBody(List<dynamic> components, Map<String, String> variables) {
  final bodies = components.whereType<Map>().where(
    (c) => '${c['type']}'.toUpperCase() == 'BODY',
  );
  final text = bodies.isEmpty ? '' : '${bodies.first['text'] ?? ''}';
  return text.replaceAllMapped(RegExp(r'\{\{\s*([^{}]+?)\s*\}\}'), (match) {
    final token = match[1]!.trim();
    return variables['body_$token'] ?? variables[token] ?? match[0]!;
  });
}

int personalizedBodyLength(List<dynamic> components, Map<String, String> variables) =>
    personalizedBody(components, variables).runes.length;

String resolveRecipientMarkers(String text, Map<String, String> markers) =>
    text.replaceAllMapped(RegExp(r'\{\{(name|first_name|age|phone|email|birthday)\}\}', caseSensitive: false),
      (match) => markers[match[1]!.toLowerCase()] ?? match[0]!);
