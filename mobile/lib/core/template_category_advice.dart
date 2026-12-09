// Advisory only. The backend still validates category and Meta decides approval.
Map<String, String>? templateCategoryAdvice(String category, String body, List<Map<String, dynamic>> buttons) {
  if (category != 'UTILITY') return null;
  final text = '$body ${buttons.map((b) => b['text'] ?? '').join(' ')}';
  final promotional = RegExp(r'\b(discount|coupon|promo(?:tion)?|sale|shop now|buy now|offer|cashback|limited time|new collection|happy birthday|happy diwali|happy new year)\b|छूट|ऑफर|सवलत|खरेदी|जन्मदिन|वाढदिवस', caseSensitive: false).hasMatch(text) || buttons.any((b) => '${b['type']}'.toUpperCase() == 'COPY_CODE');
  if (!promotional) return null;
  return {'recommendedCategory': 'MARKETING', 'message': 'This message contains promotional or greeting content. Marketing is recommended. Utility must relate to a specific customer transaction, account, request or essential update and contain no promotions. Meta decides the final category.'};
}
