String? profileNameError(String? value) {
  final name=(value??'').trim();
  if(name.isEmpty)return 'Full name is required';
  if(!RegExp(r"^[\p{L}][\p{L}\p{M} .'-]{1,79}$",unicode:true).hasMatch(name)) {
    return 'Use letters, spaces, apostrophes, periods and hyphens only';
  }
  return null;
}
String? profileEmailError(String? value) {
  final text=(value??'').trim();
  if(text.isEmpty)return null;
  const error='Enter a valid email address';
  if(text.length>254 || RegExp(r'\s').hasMatch(text))return error;
  final parts=text.split('@');
  if(parts.length!=2)return error;
  final local=parts[0],domain=parts[1];
  if(local.isEmpty || local.length>64 || !RegExp(r"^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$").hasMatch(local) ||
      local.startsWith('.') || local.endsWith('.') || local.contains('..'))return error;
  final labels=domain.split('.');
  if(domain.length>253 || labels.length<2 || labels.any((label)=>
      !RegExp(r'^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$').hasMatch(label)))return error;
  if(!RegExp(r'^[A-Za-z]{2,63}$').hasMatch(labels.last) && !RegExp(r'^xn--[A-Za-z0-9-]{2,59}$',caseSensitive:false).hasMatch(labels.last))return error;
  return null;
}
