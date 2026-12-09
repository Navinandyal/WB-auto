import 'package:flutter_test/flutter_test.dart';
import '../lib/core/message_length.dart';

void main() {
  test('body length uses actual values and permits exactly 1024 characters', () {
    final body = [{'type': 'BODY', 'text': '{{name}}'}];
    expect(personalizedBodyLength(body, {'name': List.filled(1024, 'a').join()}), 1024);
    expect(personalizedBodyLength(body, {'body_name': List.filled(1025, 'a').join()}), 1025);
    expect(personalizedBodyLength(body, {'name': List.filled(1024, '🎂').join()}), 1024);
  });
  test('replacement values stay literal and headers are excluded', () {
    expect(resolveRecipientMarkers('Hi {{NAME}}', {'name':r'$& {{phone}}','phone':'123'}), r'Hi $& {{phone}}');
    expect(personalizedBody([
      {'type':'HEADER','text':'Header'}, {'type':'BODY','text':'{{1}} / {{2}}'},
    ], {'1':r'$& {{2}}','2':'literal'}), r'$& {{2}} / literal');
  });
}
