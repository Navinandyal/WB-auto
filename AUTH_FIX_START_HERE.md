Latest data/template update: read **DATA_FETCH_FIX_START_HERE.md** first.

# GreetSync login, administrator and password reset update

Your supplied log confirms the previous source deployed to Render, retained the completed Supabase import, installed the wake scheduler and built the APK. It does not show the mobile login response. The screenshot shows Supabase Database and Storage reporting Unhealthy while Auth reports Healthy. GreetSync uses its own mobile/password API against PostgreSQL; Supabase Auth being Healthy does not prove GreetSync's database queries are available.

## Install this complete update

Copy the contents of the ZIP's GreetSync folder into D:\Aikyam\project, replacing code. Keep your existing .env, GREETSYNC_RENDER.local.env, GREETSYNC_DEPLOYMENT.json and signing files. No private configuration is included in this ZIP. The deployment JSON example is named GREETSYNC_DEPLOYMENT.example.json so extraction cannot replace your saved live target.

If Supabase still reports Database Unhealthy, restart its database through Project Settings and wait for Database to recover. If it remains unhealthy, inspect Supabase database logs/health or contact its support; this source cannot repair platform services remotely. Do not delete tables, replace your original encryption key, reimport the backup manually or switch to Supabase Auth accounts.

Then run:

```bat
cmd.exe /d /c START_GREETSYNC.cmd
```

Install the newly generated GreetSync-production.apk. The command retains completed database imports and existing signing identity. Version is 1.0.10+11. This download is complete source, not a signed APK built here.

## Changes

- Login/auth health probes recover after transient database failures without rerunning schema creation. Unavailability is HTTP 503 rather than a misleading invalid-password response.
- Mobile requests allow up to 150 seconds for Render cold starts. HTML startup pages get a readable startup message. Saved sessions survive network/503 failures. Simultaneous refreshes share one operation.
- Existing administrator password hashes survive backend restarts. No imported business password is changed by this update.
- Both password-reset API aliases share real email delivery, code expiry, five-attempt limit, request throttling and one-time transactional reset. Reset revokes refresh sessions and biometric credentials. Codes are not returned to the app or logged.
- Local administrator recovery is available if the original password is unknown.

## Recover administrator access if needed

After running production setup, use:

```bat
RECOVER_ADMIN_PASSWORD.cmd
```

It prompts twice for a hidden password of 12-256 characters and uses the database access already saved on your development computer. It only updates the existing fixed administrator and records an audit event; it does not create/promote a business owner. Sign in with the existing administrator number and your newly chosen password. Keep this operator-only tool and private configuration off shared machines.

## Enable email password reset once

The old code generated an OTP but had no production SMS/email sender, so the OTP could never reach a user. This release uses Resend email. Add these to GREETSYNC_RENDER.local.env:

```env
RESEND_API_KEY=your_private_resend_api_key
PASSWORD_RESET_FROM=GreetSync <support@your_verified_domain>
```

Use a verified sender domain and real registered recovery email for each user, then rerun START_GREETSYNC.cmd to deploy the settings. No email-provider credentials were supplied here. Until configured, reset shows an explicit configuration message, not a false 'code sent' success. It does not send an SMS or use Supabase Auth SMTP settings. If an account has no recovery email, an administrator must assist after verifying the user's identity. The fixed local administrator may use the local recovery command.

## Verification and limits

Backend TypeScript/production builds and PostgreSQL fixture tests cover the changes. Live user passwords, the installed phone build, Supabase platform health and provider email delivery were not accessible here. Native Windows/Flutter builds must run on your development computer. Free Render still sleeps after 15 idle minutes and uses the existing 20-minute Supabase wake job; exact schedule timing is not guaranteed.

Official references:
- https://supabase.com/kb/troubleshooting/project-status-reports-unhealthy-services
- https://resend.com/docs/api-reference/emails/send-email
