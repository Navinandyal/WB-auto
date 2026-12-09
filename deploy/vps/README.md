# Optional always-on VPS deployment

This is an alternative deployment starting point, not a completed migration. The existing Windows Render/Supabase command is unchanged. No live VPS, DNS, billing or database was modified. Docker Compose runtime/TLS/restore have not been exercised here.

Use a dedicated GreetSync directory/project and a dedicated database. Do not reuse LetZShop/Profiqon database volumes, credentials, host ports or deployment scripts. The example exposes only 127.0.0.1:3800 for an existing HTTPS reverse proxy; PostgreSQL has no public port. Check capacity first before sharing an existing VPS. A 2–4 vCPU/8 GB starting allocation is an engineering estimate for initial testing, not a guaranteed user/message capacity. Add off-server backups, monitoring, patching and a recovery test.

## Before cutover

1. Choose the target VPS and an HTTPS API domain. Copy the complete project into its own directory.
2. Copy .env.runtime.example to .env.runtime in this directory, fill private settings, and preserve the exact original AUTH_TOKEN_SECRET and CREDENTIAL_ENCRYPTION_KEY. Copy the other existing Meta/Gemini/Firebase/email settings. Never commit this file. URL-encode the password in DATABASE_URL. Use a restricted application database role for the final production setup; the provided Docker initializer is a basic single-role starting point.
3. Validate Compose configuration. From the GreetSync project root: docker compose --env-file deploy/vps/.env.runtime -f deploy/vps/compose.yml config --quiet
4. Start only PostgreSQL: docker compose --env-file deploy/vps/.env.runtime -f deploy/vps/compose.yml up -d postgres
5. Test a restore into a separate staging database first. Before the final cutover, stop the old backend/worker, take the final PostgreSQL backup of application data/schema, and restore into the empty GreetSync database using compatible PostgreSQL tools. Preserve IDs, sequences, password hashes, media, encrypted WABA credentials, queued jobs and message history; verify table counts and links. Do not restore Supabase-managed auth/storage/system schemas into this application database. Do not overwrite a nonempty target. Check ownership/RLS and role compatibility. Do not seed or reset existing users or regenerate encryption keys.
6. Review in-flight PROCESSING jobs as uncertain sends, not as automatically replayable jobs. Existing ACCEPTED/SENT/DELIVERED/READ jobs must not be reset to SCHEDULED. Ensure the old worker remains stopped when the new one is enabled.

## Start after the restore is verified

From the project root:

docker compose --env-file deploy/vps/.env.runtime -f deploy/vps/compose.yml --profile application up -d --build api

The backend initializes compatible schema/index changes and runs its existing durable PostgreSQL queue while the process is awake. Restart policies restart containers; they do not provide high availability if the VPS itself fails. Start with one application/sending instance: distributed send-rate coordination and multi-node capacity are not included in this update.

Configure an HTTPS reverse proxy for your API domain to 127.0.0.1:3800 without replacing any existing website configuration. Verify /api/health, real business/admin login, recovery email, template reads, a tiny opt-in send, receipt webhooks, future scheduling and a process restart before a 2,000-recipient campaign. Preserve account keys and user isolation. Backups and a successful restore drill are required for recoverable operations.

If the API origin changes, update Meta's allowed domains, Embedded Signup redirect/callback and permanent webhook URLs with the same verify token; verify callbacks before bulk sends. Rebuild the mobile app with API_BASE_URL set to the verified new HTTPS domain and preserve the existing Android signing identity. The Windows START_GREETSYNC.cmd still targets the saved Render workflow; it does not automatically configure SSH, migrate PostgreSQL or deploy this VPS example.

After cutover, queries to PostgreSQL on the same private Docker network no longer produce Supabase pooler egress for the migrated database. Mobile downloads, Meta API traffic and backups still use the VPS/provider's transfer allowance. Existing files remain stored in the application database in this release; object-store media migration is a separate change. A private object store with authorized expiring download URLs is recommended as media usage grows.
