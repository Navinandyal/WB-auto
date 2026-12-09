import 'package:flutter_test/flutter_test.dart';
import '../lib/core/profile_validation.dart';
void main(){
  test('profile validation supports names and rejects malformed domain labels',(){
    expect(profileNameError('Hermione@Granger#123'),isNotNull);
    expect(profileNameError('सीमा पाटील'),isNull);
    expect(profileNameError("Anne-Marie O'Neil"),isNull);
    for(final value in ['admin@example..com','admin@-example.com','admin@example-.com','admin@@example.com']) {
      expect(profileEmailError(value),isNotNull);
    }
    expect(profileEmailError('admin@greetsync.comlocal.com'),isNull);
    expect(profileEmailError('owner+test@aikyam.co.in'),isNull);
  });
}
