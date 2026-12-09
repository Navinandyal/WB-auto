# Test GreetSync Coexistence — 26 November 2026

## This release

Android source 1.0.19+20 fixes `Unsupported operation: Platform._operatingSystem` in Flutter web. The Meta button uses a browser-safe launcher. Android can still open native Chrome; an unavailable Chrome plugin or a false native result falls back to the default browser. The helper rejects non-HTTPS and credential-bearing signup URLs. This is a client-side fix, so restart/rebuild the client.

Extract the complete project while preserving private deployment configuration, encryption/authentication keys and signing files. Stop the running Flutter process with Ctrl+C, then:

```bat
cd /d D:\Aikyam\project
RUN_CHROME.cmd https://wb-auto-w6nv.onrender.com
```

For the phone:

```bat
RUN_PRODUCTION_SETUP.cmd
```

Allow popups for the localhost GreetSync tab. Click Continue with Meta and complete the flow in the new browser tab. Return to the GreetSync tab to see the session result. No APK is included in this source ZIP.

## Official Meta testing choices

| Goal | Method | What it proves |
| --- | --- | --- |
| Inspect Embedded Signup and returned assets without real messaging | Your Meta app's sandbox account + Embedded Signup Builder | Login/authorization behavior and returned IDs/code; not delivery |
| Verify API-only messaging separately | Meta's Cloud API getting-started test sender and its permitted recipient setup | Cloud API send/webhook integration; not Business app Coexistence |
| Verify Business app and GreetSync on the same existing number | A real, eligible WhatsApp Business app number that you control | Actual Coexistence onboarding and message receipt |

There is no shared username/password supplied with GreetSync. Claim test assets inside your own Meta app. Never paste an App Secret, token, Facebook password or verification code into chat or public source files.

### A. Claim the sandbox account

In Meta App Dashboard for GreetSync (App ID 937758592288836), open **WhatsApp > Quickstart > Testing Integrations > Claim sandbox account**. Remain signed in as the app admin. Then use **WhatsApp > Embedded Signup Builder** to exercise the sandbox flow and inspect returned data.

Meta documents sandbox accounts as valid for 30 days and says sandbox phone numbers cannot send or receive messages. They can return a WABA/phone ID and authorization code. This does not establish that the number is attached to an actual WhatsApp Business app.

GreetSync's production Coexistence connection requires Meta to confirm `is_on_biz_app=true` and `platform_type=CLOUD_API`. If a generic sandbox number fails that check, this is an expected mismatch, not a reason to disable the check. Use Meta's Builder to inspect that sandbox flow; use a real eligible number for GreetSync's actual Coexistence connection. This release does not create a fake connected account or mark sandbox messages delivered.

### B. Test the real Coexistence path

1. Use a number you control that is already active in the WhatsApp Business app, with another consenting WhatsApp number as the test recipient. Keep the Business app installed and up to date. Meta decides number eligibility; a newly created or unsupported account is not guaranteed to qualify.
2. For development testing, the Facebook account must have the appropriate app role and business asset access. Public customer access additionally requires Meta approvals. Tech Provider status alone does not replace permission review.
3. Save the matching App ID, App Secret and current Embedded Signup Configuration ID in GreetSync's Super Admin Meta settings. Retain the HTTPS domain and webhook settings from LOGIN_AND_META_DOMAIN_FIX.md and COEXISTENCE_TECH_PROVIDER_START_HERE.md.
4. Sign in to that business's GreetSync account, open Business app + GreetSync, and choose Continue with Meta. Use the Facebook account that manages that business. Follow Meta's instructions to verify the existing Business app number and approve pairing/sharing.
5. Confirm GreetSync displays the correct number and IDs. Send one message from the Business app and check that its echo appears once in GreetSync. Schedule one approved template to the consenting recipient and verify physical receipt and genuine delivery webhooks.
6. Your screenshot shows **No active package — business features are locked**. The GreetSync administrator must assign an appropriate active test package before testing locked sending features. Separately, ensure the Meta account's messaging/billing requirements are satisfied. Do not bypass those checks with a sandbox success flag.
7. Test another independent business only after the first passes; check that its records and sender remain isolated. Increase batch sizes gradually after real acceptance tests pass.

Do not delete or deregister your existing Business app number to test this flow. API-only test senders and Meta 555 platform numbers do not demonstrate Business app + Cloud API on the same number.

## Verification

Four Flutter test groups cover browser hosts, native Android success/fallback, desktop/blocked popups and unsafe URL rejection:

```bat
cd /d D:\Aikyam\project\mobile
flutter test test/meta_browser_test.dart test/auth_provider_test.dart
```

These Flutter tests have not been run here because Flutter/Dart are unavailable. No real Meta credentials, account pairing or message delivery was tested by this environment. Backend code is unchanged in this release. Source review confirms the affected screen no longer imports dart:io or calls Platform.

Official references checked 26 November 2026:
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview (Sandbox accounts; Embedded Signup integration helper)
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
- https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started
