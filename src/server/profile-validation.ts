const personName = /^[\p{L}][\p{L}\p{M} .'-]{1,79}$/u;
export function isValidPersonName(value: unknown): boolean {
  return personName.test(String(value ?? '').trim());
}
/** Standard unquoted mailbox + DNS hostname. Syntax does not prove ownership. */
export function isValidEmailSyntax(value: unknown): boolean {
  const text=String(value ?? '').trim();
  if (!text || text.length>254 || /\s/.test(text)) return false;
  const parts=text.split('@');
  if(parts.length!==2)return false;
  const [local,domain]=parts;
  if(!local || local.length>64 || !/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..'))return false;
  if(!domain || domain.length>253)return false;
  const labels=domain.split('.');
  if(labels.length<2 || labels.some(label=>! /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label)))return false;
  return /^[A-Za-z]{2,63}$/.test(labels.at(-1)!) || /^xn--[A-Za-z0-9-]{2,59}$/i.test(labels.at(-1)!);
}
