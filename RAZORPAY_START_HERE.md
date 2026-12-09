# GreetSync: Razorpay payments and optional AutoPay

Paid packages activate automatically after the backend verifies the captured payment. There is no administrator approval step. The customer chooses **Pay securely** for a one-time payment or enables **Automatic renewal**, accepts the terms and authorizes the Razorpay mandate. Message add-ons are one-time purchases and require an active base package.

## Configure once in the app (recommended)

After deploying this update, sign in as administrator and open **More → Razorpay setup**. Enter your merchant key ID, key secret, a webhook secret (16+ characters) and maximum renewal cycles. **Verify & save keys** makes a read-only Razorpay API request, then stores the secrets encrypted in PostgreSQL. No charge is created by verification. Complete the webhook setup displayed in the same screen. Saved secrets are never returned to the app; blank secret fields retain their existing values for the same key ID.

Admin-saved settings take precedence over environment values and survive restarts/deployments using the same database. The existing encryption key must be preserved. Switching key ID/mode is blocked until unresolved checkouts and AutoPay mandates are finished or cancelled. Test and Live use separate webhooks. Business accounts cannot view or change these settings.

The previous “Contact the administrator” message appeared when payment configuration was missing. The UI cannot create merchant credentials: you must supply your own valid Razorpay key pair and configure the signed webhook before real checkout works.

## Alternative: private environment configuration

Preserve your current private deployment configuration, database, authentication/encryption keys and Android signing files. Add these values to **GREETSYNC_RENDER.local.env** (or your private backend `.env` for local development):

```dotenv
RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
RAZORPAY_WEBHOOK_SECRET=your_random_webhook_secret_at_least_16_characters
RAZORPAY_AUTOPAY_CYCLES=12
```

Generate your own Test Mode keys in Razorpay Dashboard → Account & Settings → API Keys. Enable Subscriptions for your merchant account. Test and Live keys, payments and webhooks are separate. The public key ID is passed to Checkout; the key secret and webhook secret stay on the backend. No payment credentials are bundled in this ZIP.

In Razorpay Dashboard configure the webhook:

```text
https://YOUR-RENDER-BACKEND/api/webhooks/razorpay
```

Use the same webhook secret as the private configuration. Subscribe to `payment.captured`, `payment.failed`, `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.paused`, `subscription.resumed` and `refund.processed`. The critical recurring-payment event is **subscription.charged**. Keep your existing WhatsApp webhook unchanged. Configure automatic payment capture in Razorpay: an authorization alone never grants a paid package.

`PUBLIC_BASE_URL` must be your permanent HTTPS backend origin. The existing deployment script sets it from `GREETSYNC_DEPLOYMENT.json`. Users must be able to reach that origin from their phone. Razorpay webhooks cannot use localhost.

Then run the existing command from your project folder:

```bat
RUN_PRODUCTION_SETUP.cmd
```

It prepares the added database tables, publishes the backend with the payment secrets, verifies the release and builds/verifies the APK using your saved hosting configuration. Do not pass `-SkipApkBuild` when you want an APK. This ZIP contains source, not a prebuilt APK. Flutter and your Android toolchain must be installed on your computer. Windows Application Control blocking Flutter's `gen_snapshot.exe` is a machine policy issue that needs your administrator to permit the trusted Flutter toolchain; this source update does not bypass that policy.

## Customer flow

1. Open Billing, choose a paid package and select one-time payment or opt-in AutoPay.
2. Review the amount, interval and mandate cycle count. Complete Razorpay Checkout in the external browser. Available payment methods depend on your Razorpay account, bank and mandate support.
3. The backend checks the signature, fetches the payment from Razorpay and validates its amount, INR currency and matching order or recurring invoice before granting access. The callback and signed webhook can both confirm the same payment safely.
4. Return to Billing. App resume refreshes the payment initiated on that screen; **I have paid — refresh status** and **Payments & AutoPay → Refresh status** also reconcile directly with Razorpay. A closed browser or cancelled checkout does not count as payment.
5. Each verified recurring charge grants its own billing period. A small mandate authentication charge alone does not activate a package. Renewing the same active package preserves unused paid days; AutoPay starts at its latest paid expiry. Changing to another base plan is allowed after the existing plan expires.
6. **Turn off AutoPay** stops future charges only after provider confirmation. Existing paid access remains until its end date. Deactivation/deletion confirms cancellation first; an uncertain mandate must be reconciled before account closure.

AutoPay is not unlimited authorization: default 12 cycles, configurable from 1–120, additionally capped so the configured package does not authorize more than 96 months. Checkout and consent show the actual cap. A new agreement is needed after completion. An agreement freezes the price and quota shown when created; editing the catalogue does not silently change an existing mandate.

## Administrator controls

**Admin → More → Payments** shows business/owner, package, provider references, payment results and billing periods. No approval is required for verified payments. Administrators can reconcile a session and stop AutoPay. If a provider create request timed out, locate the matching Razorpay order/subscription using its `notes.greetsync_checkout` reference, then use **Recover checkout**. The backend validates ownership and amount before attaching it. Never create a second payment to work around an uncertain charge.

Legacy pending package requests remain available for existing records; the old purchase endpoint refuses new paid activation without verified checkout. Free packages keep the existing immediate activation behavior. Full refunds cancel only the grant belonging to that payment; partial refunds are visible in payment history and do not automatically cancel access. Process refunds in Razorpay Dashboard. Disputed payments and support review cases require administrator investigation.

## Test before accepting real payments

Use a separate staging backend/database with Test Mode keys. Exercise one-time success, failure and cancellation; AutoPay authorization and a full recurring charge; duplicate webhook delivery; browser closure after payment; expiry/renewal; cancellation; refund; and business-account isolation. Use the official Razorpay test payment details for the method selected. Check that a genuine captured payment appears in Razorpay and grants exactly one package in GreetSync. Forged responses, failed/authorized-only payments and wrong amounts must never activate a paid package.

Automated tests in this update use a mocked Razorpay gateway and local PostgreSQL-compatible database. They do not prove your merchant account, live mandate support, phone/browser or hosting configuration is enabled. Flutter is unavailable in the build workspace, so Flutter analysis, APK compilation and real-device checkout were not executed here. Finish the above staging checks on your computer before switching to Live keys and a separate Live webhook.

Render Free can sleep, so a cold start or delayed webhook can delay confirmation. Keep the configured wake workflow and use reconciliation if an event was missed. This update does not upgrade hosting or bypass provider quotas. Real Razorpay payments can incur your merchant account's charges; Test Mode does not collect real money.

Official references:

- https://razorpay.com/docs/payments/subscriptions/integration-guide/
- https://razorpay.com/docs/payments/subscriptions/test/
- https://razorpay.com/docs/webhooks/validate-test/
- https://razorpay.com/docs/api/payments/invoices/entity/

