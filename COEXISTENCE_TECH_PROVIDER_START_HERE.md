# GreetSync Tech Provider / WhatsApp Business app Coexistence

Updated 24 November 2026. Android source version 1.0.17+18.

## What this package does

Multiple independent businesses can register in GreetSync. Each business signs in to its own GreetSync account and connects one existing WhatsApp Business app number through Meta. Its sender token, WABA, contacts, templates and queued jobs remain scoped to that business. The same number cannot be connected to another GreetSync business. A sender cannot be replaced underneath existing scheduled jobs. Multiple senders within one GreetSync login are not implemented.

The business keeps its WhatsApp Business app installed. GreetSync uses Cloud API for approved-template automations on that same number. This package never calls number deregistration or migration to disconnect the Business app. App-sent messages are mirrored through Meta echoes; delivery receipts update the existing automation without resending it.

## One-time Meta setup

Your screenshot identifies Meta App ID **937758592288836** and completed Tech Provider onboarding. It does not supply the App Secret or Embedded Signup Configuration ID, or establish Advanced Access permissions.

1. In that same Meta app, create a current Facebook Login for Business configuration with the **Embedded Signup** variation and **Cloud API** product. Copy its Configuration ID. Meta's v4 documentation requires a new configuration to upgrade an older v2/v3 flow. Do not change the SDK's `sessionInfoVersion: '3'`: that is session logging, not the Embedded Signup configuration version.
2. Verify Advanced Access for `whatsapp_business_management` and `whatsapp_business_messaging`, and make the app available to your customers as required by Meta. Existing Business app number eligibility is determined by Meta.
3. In GreetSync Super Admin Meta settings, save App ID **937758592288836**, its matching App Secret, and the new Configuration ID together. Existing database platform settings take precedence over environment settings. Do not combine an old app's secret/configuration with this new App ID. Keep secrets server-side.
4. Use your permanent backend HTTPS origin for the public base URL. Configure the WhatsApp Business Account webhook as `https://YOUR-BACKEND/webhooks/whatsapp`, with the platform verify token saved in your private settings. Enable **messages**, **account_update**, **history**, **smb_app_state_sync**, **smb_message_echoes**. Retain existing template-status/category subscriptions. GreetSync verifies these required fields during onboarding and subscribes the customer's authorized WABA to the app.
5. Keep your existing AUTH_TOKEN_SECRET, CREDENTIAL_ENCRYPTION_KEY, database configuration, Android signing files and private deployment configuration. Replacing these can invalidate sessions or existing encrypted WhatsApp tokens.

Official references:
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/version-4

## Business flow

Sign in to GreetSync → WhatsApp connection → Connect with Meta → business owner signs in on Meta → follow Meta's existing WhatsApp Business app onboarding and sharing prompts → return to GreetSync. The server exchanges the authorization code, validates the issuing app and permissions, discovers the authorized WABA/number, checks `is_on_biz_app=true` and `platform_type=CLOUD_API`, and saves encrypted credentials. Ambiguous authorized numbers require selection rather than silently choosing the first number.

The owner grants contact/history sharing inside WhatsApp. Sync initiation is not sync completion. Each one-time sync request is claimed durably before contacting Meta, and reconnecting preserves its ledger. An uncertain timeout is not automatically replayed. Old connections without a trustworthy onboarding timestamp retain automation access but cannot be assigned an invented new sync window. Imported contacts do not automatically gain marketing consent.

Disconnecting in GreetSync stops automation and retains the pairing/sync ledger. To remove Meta pairing, use the Business app's Account / Business Platform settings. A signed PARTNER_REMOVED event disconnects the correct WABA even when Meta's top-level entry ID identifies the provider business.

## Run the existing deployment and APK build

Extract this entire project over your existing source folder while preserving private configuration and signing files. Run from Windows Command Prompt:

```bat
RUN_PRODUCTION_SETUP.cmd
```

Do not add `-SkipApkBuild` when you want an APK. The existing Render/Supabase deployment and APK signing verification workflow is retained. This ZIP contains source, not a prebuilt APK. Your machine needs its existing Flutter, Android SDK, Java, Git and configured deployment credentials.

## Required real-device acceptance test

Local tests use simulated Meta responses and isolated PostgreSQL, not real WhatsApp numbers. No personal or test WhatsApp numbers are owned by this coding environment. A production connection cannot be certified without your eligible numbers and account configuration.

1. Connect business A's eligible existing Business app number. Confirm the WABA and Phone Number ID match that business; confirm the Business app still sends and receives.
2. From that Business app, send a message to a consenting test recipient; confirm one mirrored outbound record, including after webhook replay.
3. Schedule an approved template from GreetSync to that recipient. Confirm physical receipt, Business app visibility where supported, and genuine sent/delivered/read webhook updates. API acceptance alone is not delivery.
4. Repeat independently with business B and another eligible number. Verify neither business can see or send with the other's account, contacts or templates.
5. Reconnect A and confirm previously requested history sync is not submitted again. Declining history sharing must not disable otherwise valid automation.
6. Remove platform pairing in A's Business app. Confirm A becomes disconnected and newly attempted automation stops; B remains connected.
7. Increase opted-in test batches gradually. Queues support up to 2,000 recipients per campaign, but actual delivery depends on Meta eligibility, template status, limits, account quality, recipient availability and hosting capacity. Do not treat a queued count as a delivery guarantee.

Render Free can sleep and cannot guarantee continuously punctual scheduled execution. This update preserves your hosting settings and does not purchase or upgrade a plan. For strict always-on scheduling, use an always-running backend/worker such as your existing VPS starter deployment. Scheduled API templates still follow Meta's messaging and consent requirements; Business app activity does not bypass those rules.
