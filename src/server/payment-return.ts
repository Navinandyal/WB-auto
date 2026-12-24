/** Return destinations never carry payment credentials or grant access. */
export function paymentReturnUrl(value: unknown, env: NodeJS.ProcessEnv = process.env): string {
  if (value === undefined || value === null || value === '') return 'greetsync://payment-return';
  if (typeof value !== 'string' || value.length > 2048) throw Object.assign(new Error('Invalid payment return address.'), {statusCode: 400});
  let url: URL;
  try { url = new URL(value); } catch { throw Object.assign(new Error('Invalid payment return address.'), {statusCode: 400}); }
  const allowed = new Set<string>();
  for (const raw of [env.PUBLIC_BASE_URL, env.APP_URL, env.META_PUBLIC_BASE_URL, ...String(env.CORS_ALLOWED_ORIGINS || '').split(',')]) {
    try { if (raw) allowed.add(new URL(raw.trim()).origin); } catch {}
  }
  const local = env.ALLOW_LOCAL_WEB !== 'false' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || !['http:', 'https:'].includes(url.protocol) ||
      (!local && (url.protocol !== 'https:' || !allowed.has(url.origin)))) {
    throw Object.assign(new Error('This payment return address is not enabled for GreetSync.'), {statusCode: 400});
  }
  // No bank result, tokens or caller-supplied query parameters are forwarded.
  url.search = ''; url.hash = '';
  return url.toString();
}
