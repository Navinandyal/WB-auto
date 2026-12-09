# Login, Chrome and Meta domain fixes — 24 November 2026

## What the screenshots show

These are separate connections:
- The Facebook popup explicitly reports **JSSDK unknown host domain**. Meta rejected the origin hosting GreetSync's Embedded Signup bridge. It is a Meta app allowlist setting, not an incorrect GreetSync password.
- Flutter running at `localhost:38419` reports a backend connection failure. This package fixes missing browser CORS support and provides an explicit backend URL launcher. A plain Flutter run from a source package with blank backend defaults can otherwise target the wrong origin.
- Forgot password uses the same backend, so a browser connection failure blocks it too. Sending reset emails additionally requires the existing verified email-provider configuration.

## A. Meta settings: required once in your own app

Open https://developers.facebook.com/apps/937758592288836/ and select **Facebook Login for Business > Settings > Client OAuth settings**.

For the backend shown in your screenshot:

| Setting | Value |
| --- | --- |
| Login with the JavaScript SDK | Yes |
| Allowed Domains for the JavaScript SDK | `https://wb-auto-w6nv.onrender.com` |
| App Domains in basic app settings | `wb-auto-w6nv.onrender.com` |
| Website Site URL, if the platform asks | `https://wb-auto-w6nv.onrender.com/` |
| OAuth redirect origin | `https://wb-auto-w6nv.onrender.com/` |
| Legacy server callback URI used by this project | `https://wb-auto-w6nv.onrender.com/meta/embedded-signup/callback` |

Keep Client OAuth Login, Web OAuth Login, Enforce HTTPS, Embedded Browser OAuth Login and Strict Redirect URI Mode enabled as required by Meta's Embedded Signup implementation guide. Keep the current Embedded Signup Configuration ID and App Secret from this SAME app in GreetSync Super Admin settings. If the deployed origin differs, use that actual HTTPS origin everywhere above.

Save changes, close the failed Facebook popup, return to GreetSync and start a NEW connection. Allow Facebook popups. Brave Shields can block the SDK; if it does, allow Facebook for this onboarding page or use Chrome. Browser extensions are not the explanation for the explicit unknown-host error: that still requires the Meta allowlist fix. Do not disable Chrome web security.

The localhost address hosts Flutter, but the Facebook SDK runs on the Render bridge shown in your mobile screenshot. Adding localhost alone to Meta does not fix this popup. These Meta dashboard settings cannot be changed by a project ZIP or a laptop command.

Official guide: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/implementation

## B. Deploy the backend fix and build the phone APK

Extract the full project over your source while preserving `GREETSYNC_RENDER.local.env`, `.env`, `GREETSYNC_DEPLOYMENT.json`, encryption/authentication secrets and Android signing files.

From Windows Command Prompt:

```bat
cd /d D:\Aikyam\project
RUN_PRODUCTION_SETUP.cmd
```

Install the newly generated APK. Do not use `-SkipApkBuild` if you need a new APK. This package retains the existing deployment workflow, database and Coexistence changes. No live deployment or APK build was performed in the coding environment.

## C. Run Flutter in laptop Chrome

After deploying the backend update:

```bat
cd /d D:\Aikyam\project
RUN_CHROME.cmd https://wb-auto-w6nv.onrender.com
```

The launcher checks backend health, confirms the browser login preflight is allowed, installs Flutter dependencies and opens Chrome on localhost port 8080. It reads the saved deployment/backend URL when run without the argument. With a different current backend, supply its actual HTTPS origin.

Equivalent manual commands:

```bat
cd /d D:\Aikyam\project\mobile
flutter pub get
flutter run -d chrome --web-port=8080 --dart-define=API_BASE_URL=https://wb-auto-w6nv.onrender.com
```

No CORS-disable browser flags are needed. Keep the terminal open while running Flutter. Existing localhost tabs on a different port will use separate browser storage; sign in normally in the new tab.

## D. Password recovery configuration

In your PRIVATE `GREETSYNC_RENDER.local.env`, verify these existing settings are populated with your own valid provider credentials and a verified sender:

```dotenv
RESEND_API_KEY=YOUR_REAL_RESEND_API_KEY
PASSWORD_RESET_FROM=GreetSync <support@YOUR_VERIFIED_DOMAIN>
```

Do not copy those placeholder values literally. Rerun `RUN_PRODUCTION_SETUP.cmd` after changing real settings so they reach the backend. The account must have a valid registered recovery email. The reset code is sent by email, not by Facebook or WhatsApp. Codes are not returned in API responses.

| Result | Next step |
| --- | --- |
| Unable to reach GreetSync | Check the HTTPS backend, deploy this CORS update for Chrome, and use the launcher |
| RESET_DELIVERY_NOT_CONFIGURED | Set the two real private settings above and redeploy |
| RESET_DELIVERY_FAILED | Check provider credentials, verified sender and provider delivery logs |
| RESET_EMAIL_MISSING | Administrator must correct the account's registered recovery email |
| DATABASE_UNAVAILABLE | Check Render logs and Supabase availability; the password was not checked |
| Account pending approval | Administrator approval is required; password reset does not bypass approval |

## Browser API policy

The backend accepts exact configured origins and localhost/127.0.0.1/IPv6-loopback Flutter origins. It answers OPTIONS before database/authentication middleware and retains CORS headers on login/reset errors. Arbitrary websites and null origins are rejected; credentialed cookies and wildcard origins are not enabled. Optional `CORS_ALLOWED_ORIGINS` is a comma-separated list of additional exact web origins. Set `ALLOW_LOCAL_WEB=false` to disable laptop Flutter access when no longer needed.

## Verification limits

Local tests cover real HTTP CORS preflights, readable login/reset error responses, native requests, blocked lookalike domains, existing PostgreSQL password reset scenarios and simulated Facebook bridge behavior. No live Meta dashboard setting, real reset email delivery, Flutter/Chrome native run or phone APK build was performed here. A public health lookup from this environment could not reach the service, so current production availability was not verified.
