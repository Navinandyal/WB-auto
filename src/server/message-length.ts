/** GreetSync's requested personalized BODY limit (not the JSON payload size).
 * Replace in one pass: values containing $&, or another {{token}}, stay literal. */
export const MESSAGE_BODY_LIMIT = 1024;
export function personalizedBody(components: any[], variables: Record<string, any> = {}) {
  const body = (Array.isArray(components) ? components : []).find(c => String(c?.type).toUpperCase() === 'BODY');
  return String(body?.text ?? '').replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, token) =>
    String(variables[`body_${token.trim()}`] ?? variables[token.trim()] ?? match));
}
export function bodyLengthCheck(components: any[], variables: Record<string, any> = {}) {
  const length = Array.from(personalizedBody(components, variables)).length;
  return {length, valid: length <= MESSAGE_BODY_LIMIT,
    error: length > MESSAGE_BODY_LIMIT ? `Message body has ${length} characters after personalization; maximum is ${MESSAGE_BODY_LIMIT}. Shorten the template or variable values.` : null};
}

export function resolveRecipientMarkers(text:string, markers:Record<string,string>) {
  return text.replace(/\{\{(name|first_name|age|phone|email|birthday)\}\}/gi,
    (match, token) => markers[token.toLowerCase()] ?? match);
}
