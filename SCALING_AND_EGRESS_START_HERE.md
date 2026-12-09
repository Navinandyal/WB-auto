# GreetSync: 2,000-recipient queues and lower transfer

16 November 2026. Backend release render-supabase-scale-20261116; mobile 1.0.15+16.

## What the screenshot shows

The screenshot shows 24.10 GB uncached egress, 5 GB included and 19.10 GB overage for 21 October–21 November. Cached egress is zero. Most of the plotted traffic is around 23–24 October, with much smaller later spikes; the graph does not prove that today's app is still transferring that volume. The banner says a prior-cycle overage has started a grace period and warns about restrictions from 24 November if the organization remains over quota. The screenshot is not an endpoint-level trace and is for All projects, so this code review cannot attribute all 24.10 GB exclusively to GreetSync.

Egress is data leaving Supabase, including query results through Supavisor, not how much storage is occupied. Existing metered transfer cannot be subtracted with a code patch or by deleting files. Supabase says egress accumulates over a billing cycle and resets in the next cycle; its dashboard remains authoritative about your restriction/grace-period state. Lower new usage rather than repeatedly recreating projects.

Official references:
https://supabase.com/docs/guides/platform/manage-your-usage/egress
https://render.com/docs/free

## Why the code could create a large spike

Earlier versions repeatedly read full template components, including inline media, for dashboard counts; read profile logos for account-status checks; fetched full history; and repeatedly refreshed details. The previous update fixed several of those paths. This review additionally found full contact photos in audience/group/worker reads and FutureProvider error probes that initialized hidden screens and started their network reads. Merely removing an image after fetching a database row does not save Supabase egress: projection must happen in SQL.

Example only, not a measured attribution: a 10 MB attachment downloaded 2,000 times is roughly 20 GB of transfer, before protocol/Base64 overhead. A small number of oversized requests can therefore cost more transfer than thousands of small text/status requests. API count and payload size both matter.

## Implemented in this update

- Send Now and future schedules accept up to 2,000 distinct recipients, subject to existing business ownership, consent, package and Meta rules. Larger audiences are rejected explicitly. One submission queues the audience; delivery is processed in bounded worker rounds, not 2,000 simultaneous HTTP sends.
- Queue writes use statements of at most 100 recipients inside one transaction. A late error rolls back all chunks. Future schedules now use the same durable recipient/request keys and transaction-scoped capacity checks as Send Now, and compare the requested schedule timestamp through saved variables. New app requests already retain their request ID. Legacy callers that omit requestId cannot get replay protection across separate requests.
- Mobile requests compact results: at most 50 confirmed previews, exact overall counts, and up to 50 failed/skipped details. The compact results list is intentionally partial; all committed recipients remain in database history. Notifications cannot turn an already-committed schedule into a reported queue failure.
- New history endpoint /api/automations/feed returns 50 records by default, up to 100, with a stable before-ID cursor. The mobile app has Load 50 older messages and explicitly labels counts/filters as applying to loaded history. Historical rows are not deleted. Older API clients may still use the legacy unpaged history route, so install the new APK and retire older client builds to realize this saving.
- Contact audience and group selection skip photo bytes in SQL. Worker contact reads skip photos too. The ordinary contact-management photo flow remains intact. Selection renders 100 matching contact tiles at a time and can select the first 2,000 without rendering every row. Audience metadata is still loaded for that business; this is not server-side paginated contact search.
- Hidden FutureProviders are no longer initialized just to ask whether they have an error. This prevents hidden contacts/settings/profile reads. A compact reminder endpoint returns the next 64 future schedules for local phone reminders, independently of the paginated history; server delivery still processes the full queue. Automatic reminder-list refresh is limited to once per ten minutes while the app is foregrounded; explicit schedule mutations invalidate that cache. Android tracks the new bounded reminder set to cancel removed/cancelled entries, and sign-out clears tracked reminders; iOS uses its existing schedule reconciliation. Native reminder behavior still needs phone testing.
- The worker chooses small rounds across businesses using their latest persisted claim time. More than 25 active businesses rotate across rounds instead of being permanently excluded by earlier backlogs. Conditional per-job claims and the existing recipient pacing remain. Start with one sending process; no distributed global sender-rate limiter or multi-node deployment was added.
- New indexes support owner history, due queues and recent claims. The prepared-schema marker was bumped so existing deployments run the compatible index migration. No business data or signing/encryption identities are replaced.
- Recent confirmed rows are bounded in client memory and cleared across account changes; in-flight pagination/status work is guarded against later account changes.

The previous successful-media-check reuse, explicit saved-attachment loading, polling reductions and safe bounded pre-send retries remain in place. No fake delivered status and no automatic replay of uncertain sends are added.

## Measure instead of guessing

From the existing Render/Supabase project directory with its private configuration:
node tools/egress-audit.mjs

The read-only script aggregates stored payload lengths inside PostgreSQL, returning only counts and sizes for templates, contact photos, profile logos and saved message media. It does not download those images or print recipient details/secrets. Stored size is not historical billed transfer.

A signed-in admin can request GET /api/admin/traffic. It reports request counts and response body bytes by registered route pattern since that backend process started. It never records raw query strings, IDs, token headers or request/response bodies. These counters reset at restart and exclude database traffic, TLS/headers, and streams without Content-Length. They are diagnostic evidence, not a replacement for Supabase/hosting billing. Compare the largest/most frequent routes with the Supabase per-service breakdown. Shared Pooler egress points to database results; Storage egress points to object downloads.

For exact recipient failure codes, the existing read-only command remains:
node tools/bulk-send-report.mjs

## Continuous operation and alternatives

Optimization cannot promise 24/7 availability on sleeping/free services or arbitrary scale inside a 5 GB allowance. Render Free sleeps after idle periods and may suspend service at usage limits. WhatsApp message charges and per-business portfolio limits are separate from hosting.

Option A: always-on paid Render compute plus a suitable Supabase plan. This changes the least infrastructure and retains managed database operations, but usage must still be monitored and can be metered.

Option B (recommended for control/predictable infrastructure): an always-on VPS with the API/one sending process and PostgreSQL on a private network. Migrating this application's database off Supabase removes Supabase database-transfer metering for those future queries. VPS bandwidth/storage, database administration, backups, patching and disaster recovery remain your responsibility. Start with a 2–4 vCPU/8 GB allocation as an engineering test target; measure before sharing an existing server or promising a user capacity. See deploy/vps/README.md and the optional Compose/environment examples. Those files are a configurable starting point, not an already-executed migration or tested live deployment.

Option C: always-on VPS/API with optimized Supabase retained initially. This avoids sleeping compute and simplifies a staged transition, but does not remove Supabase's database quota.

For larger media volumes, move files out of relational rows to a private object store and store object IDs/metadata in PostgreSQL. Cloudflare R2 currently offers egress-free object delivery, while storage/operations and connected services have their own prices. Use authorized expiring URLs; proxying every download through the API still consumes API-host bandwidth. R2 integration and migration of existing media are recommendations, not implemented features of this ZIP.
https://developers.cloudflare.com/r2/pricing/

Meta remains authoritative about who can be messaged. Its unique-recipient messaging limit is shared at business-portfolio level and can be lower than 2,000; server capacity does not raise that limit. Keep consent, approved templates, billing, quality and limits valid for each connected business.
https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits

## Install on the current hosting workflow

Copy the GreetSync contents over the existing project, preserving .env, GREETSYNC_RENDER.local.env, the filled GREETSYNC_DEPLOYMENT.json and Android signing files. Back up source/config first, especially if your team made additional changes after the last project ZIP in this chat. Run:
cmd.exe /d /c START_GREETSYNC.cmd

This is still the saved Render/Supabase deploy-and-APK workflow. Install the new APK 1.0.15+16. The optional VPS files are not automatically deployed by that Windows command. No hosting account, billing plan, DNS or database migration has been changed here. Final VPS deployment requires a chosen server/domain, private configuration, a tested backup/restore and a controlled old-worker shutdown to avoid duplicate sends.

## Validation and limits

See TEST_REPORT.md. The tests exercise queue correctness and bounded data reads locally, with simulated Meta sends. They are not a live 2,000-message delivery test, native APK test or concurrent production load benchmark. Registered-user count alone cannot determine capacity: active businesses, messages per day, overlapping campaigns, attachment sizes and required delivery latency must be measured on the chosen host. Existing package limits remain enforced; configure a package with sufficient allowance rather than bypassing billing checks.
