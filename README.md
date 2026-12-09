Banner-free screens update: read **BANNER_FREE_START_HERE.md** first.

Dashboard, More and payment setup update: read **MORE_PAYMENTS_UI_START_HERE.md** first.

Razorpay payments and optional AutoPay: read **RAZORPAY_START_HERE.md**. Paid packages activate automatically after backend verification.

Latest Scheduled/egress update: read **SCHEDULED_EGRESS_FIX_START_HERE.md** first.

Latest data/template update: read **DATA_FETCH_FIX_START_HERE.md** first.

Current login/admin/reset update: read **AUTH_FIX_START_HERE.md** first. This ZIP provides `GREETSYNC_DEPLOYMENT.example.json`; preserve your existing configured `GREETSYNC_DEPLOYMENT.json`. For a new installation, copy the example to that name.

# GreetSync

**Current hosting: Render backend + Supabase PostgreSQL.** Start with [RENDER_SUPABASE_START_HERE.md](RENDER_SUPABASE_START_HERE.md).

After filling your one-time private configuration and backup path, run:

```bat
RUN_PRODUCTION_SETUP.cmd
```

This restores the database once, pushes backend source to the configured Render Git repository, deploys and verifies the exact release, then builds/signature-checks `GreetSync-production.apk` (Android **1.0.11+12**). It retains existing business/admin workflows, WhatsApp connections, contacts/groups, templates, scheduled jobs and bulk sending.

The new Render/Supabase settings and your database backup have not been supplied. There is no prebuilt APK or live cloud deployment inside this ZIP. Preserve your existing `.env` encryption/auth secrets and Android signing files. Private files and backups are not pushed with backend source.

Read the setup guide for the free Render instance with Supabase wake scheduler, Supabase Session pooler, first restore, Meta callback/domain changes and test limitations. Other dated guides describe older releases; their Railway hosting instructions are historical.
