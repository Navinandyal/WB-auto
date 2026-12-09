Latest Scheduled/egress update: read **SCHEDULED_EGRESS_FIX_START_HERE.md** first.

# GreetSync data loading and template update

## What the screenshots establish

Contacts and template category review display a generic server-connection error. The password-reset screen reaches the API and reports that email delivery is not configured. These are different conditions. A public read-only check of your Render `/api/health` returned HTTP 200 for the previously deployed auth release during this investigation; protected contact/template requests could not be replayed here without your user session. No private password/token was requested or used.

## Install and run

Copy this ZIP's GreetSync contents into D:\Aikyam\project, replacing source files. Preserve your .env, GREETSYNC_RENDER.local.env, GREETSYNC_DEPLOYMENT.json and Android signing files. The ZIP includes only GREETSYNC_DEPLOYMENT.example.json, so it cannot replace your filled deployment target.

Run:

```bat
cmd.exe /d /c START_GREETSYNC.cmd
```

This retains the completed Supabase import, migrates and marks the current schema ready, deploys the backend, verifies its exact release/target, retains the existing 20-minute wake scheduler and builds GreetSync-production.apk (1.0.11+12). Install that new APK on the phone.

## Fixes and speed changes

- Successful authenticated database reads now clear a stale offline flag. Previously an idle pool socket failure could leave template endpoints returning unavailable even after the connection recovered.
- Template category advice runs locally without an extra authenticated request. The server still validates all template content/categories and Meta still determines approval. Saving/submitting still needs an internet connection; no approval or successful save is fabricated.
- A successfully migrated Supabase target gets a schema-version marker. Render startup verifies the target and version and skips repeated DDL/RLS changes when they match. Missing, old or mismatched markers take the full schema path. Source authors must bump preparedSchemaVersion whenever schema/RLS changes. Setup migrations still run the full preparation before deployment.
- Contacts have an owner/name/id lookup index. Simultaneous identical GETs are shared only while in flight and keyed by the current session. No persistent/cross-account data cache was added.
- GET requests retry once after HTTP 502/503/504. Mutating POST/PUT requests, WhatsApp sends and template submissions are never automatically replayed by this change.
- Error screens distinguish HTTP failures from connectivity failures and provide a request reference for matching Render logs. Server diagnostics exclude credentials, query strings and request bodies.

These changes reduce avoidable work and requests. They do not claim a measured phone-speed benchmark. Free Render still sleeps after idle traffic and cold starts remain slower than an awake service. Provider outages, an unhealthy Supabase database and Meta errors still require their actual causes to be resolved.

## Password reset: required email settings

The error in the screenshot means real email credentials have not been supplied. Configure these once in GREETSYNC_RENDER.local.env, using a real Resend key and a verified sender:

```env
RESEND_API_KEY=your_private_resend_key
PASSWORD_RESET_FROM=GreetSync <support@your_verified_domain>
```

Then rerun START_GREETSYNC.cmd to apply them to Render. The account must have a valid registered recovery email. Resend accepting an email is not a guarantee of inbox delivery; check its delivery logs/spam if needed. The production script now prints an ACTION REQUIRED notice when these settings are missing. No sender account, API key or test email delivery was available here, and this source cannot invent those settings. It does not send SMS or use Supabase Auth SMTP.

If you need administrator access before email is configured, run RECOVER_ADMIN_PASSWORD.cmd locally; it prompts for a hidden new password for the existing administrator. Other users can contact the administrator for identity-verified assistance. Existing business passwords are retained.

## Validation and limits

Backend tests include actual PostgreSQL fixtures for schema markers and password reset/recovery, and a middleware regression for recovery from the stale offline flag. TypeScript and production backend builds pass. Updated mobile Dart and Windows scripts were reviewed but were not compiled/run natively in this environment. No new signed APK is included; your Windows command builds it. Live protected API requests and on-phone template creation remain to be verified after deployment. The ZIP is complete source, not a guarantee of zero future network/provider errors.
