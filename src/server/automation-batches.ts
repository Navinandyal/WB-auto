import {sql} from 'drizzle-orm';
import {automations} from '../db/schema.ts';
import {pageOptions} from './pagination.ts';

// Persisted request IDs identify a submission, not a mutable contact-group membership.
export const batchKeySql = `CASE WHEN send_request_id ~ '^[0-9]+:[A-Za-z0-9_-]{8,128}:[0-9]+$' THEN regexp_replace(send_request_id, ':[0-9]+$', '') ELSE 'single_' || id::text END`;
export function batchCondition(raw: unknown) {
  if (raw == null) return undefined;
  const key = String(raw);
  if (!/^(?:[0-9]+:[A-Za-z0-9_-]{8,128}|single_[0-9]+)$/.test(key))
    throw Object.assign(new Error('Invalid message batch.'), {statusCode:400});
  return sql`CASE WHEN ${automations.sendRequestId} ~ '^[0-9]+:[A-Za-z0-9_-]{8,128}:[0-9]+$' THEN regexp_replace(${automations.sendRequestId}, ':[0-9]+$', '') ELSE 'single_' || ${automations.id}::text END = ${key}`;
}
export async function readAutomationBatches(database: {query:(...args:any[])=>Promise<any>}, owner:number|null, query:any) {
  const {limit,before}=pageOptions(query);
  // Aggregate in PostgreSQL: one small row per batch, no message/media transfer.
  const result = await database.query(`SELECT * FROM (
    SELECT ${batchKeySql} AS "batchKey", max(id) AS id,
      coalesce(max(nullif(variables->>'__audience_label','')), 'Selected contacts') AS label,
      max(template_snapshot->>'name') AS "templateName",
      min(scheduled_at) AS "scheduledAt", count(*)::int AS total,
      count(*) FILTER (WHERE status IN ('SENT','DELIVERED','READ'))::int AS sent,
      count(*) FILTER (WHERE status='FAILED')::int AS failed,
      count(*) FILTER (WHERE status IN ('SCHEDULED','PROCESSING'))::int AS queued,
      count(*) FILTER (WHERE status='ACCEPTED')::int AS pending,
      count(*) FILTER (WHERE status NOT IN ('SENT','DELIVERED','READ','FAILED','SCHEDULED','PROCESSING','ACCEPTED'))::int AS other
    FROM automations WHERE ($1::int IS NULL OR owner_user_id=$1)
    GROUP BY ${batchKeySql}
  ) batches WHERE ($2::int IS NULL OR id<$2) ORDER BY id DESC LIMIT $3`, [owner,before,limit+1]);
  const items=result.rows.slice(0,limit);
  return {items,nextCursor:result.rows.length>limit?items.at(-1).id:null};
}

export async function readAutomationSummary(database:{query:(...args:any[])=>Promise<any>},owner:number|null) {
  const result=await database.query(`SELECT count(*)::int AS total,
    count(*) FILTER (WHERE status IN ('SENT','DELIVERED','READ'))::int AS sent,
    count(*) FILTER (WHERE status='FAILED')::int AS failed,
    count(*) FILTER (WHERE status IN ('SCHEDULED','PROCESSING'))::int AS queued,
    count(*) FILTER (WHERE status='ACCEPTED')::int AS pending,
    count(*) FILTER (WHERE status NOT IN ('SENT','DELIVERED','READ','FAILED','SCHEDULED','PROCESSING','ACCEPTED'))::int AS other
    FROM automations WHERE ($1::int IS NULL OR owner_user_id=$1)`,[owner]);
  return result.rows[0];
}
