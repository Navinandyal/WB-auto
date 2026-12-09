# Razorpay update — 1 December 2026

Mobile source version: **1.0.26+27**. Backend release: **render-supabase-more-payment-setup-20261201**.

## Included

- Hosted Razorpay Checkout launched from Billing, with one-time payments and opt-in subscription mandates.
- Automatic package activation after server-side signature and captured-payment checks; no paid-package approval queue.
- Frozen price, duration and quota for each agreement; recurring invoice periods determine renewal access. Dates are written explicitly in UTC.
- Atomic, owner-scoped grants; duplicate callbacks/webhooks cannot grant twice. Failed, unsigned, uncaptured, wrong-amount and unrelated payments cannot activate packages.
- Payment history, reconciliation, confirmed AutoPay cancellation and administrator recovery of uncertain provider references. Account deactivation/deletion stops mandates first; paid periods are retained on cancellation.
- Added payment tables are protected by the existing Supabase access rules and included in the application backup/restore allowlist. No Supabase-managed auth/storage schema is changed.
- Existing one-command deployment forwards private Razorpay configuration and builds/verifies the APK on the user's machine.

## Verification completed

`npm run lint` passed. `npm run build` passed. `npm test` passed **215/215** tests, including 13 payment tests with a mocked provider and PGlite database.

Payment coverage includes concurrent duplicate confirmation, price/quota snapshots, signatures, amount/order/owner isolation, consent, mandate-only authentication, recurring charges, late events, renewal dates, add-ons, partial/full refunds, cancellation, account closure, uncertain provider creation, history pagination, HTTP authorization and hosted-script syntax.

## Required before live use

Your private Razorpay keys, an enabled merchant subscription account, matching public HTTPS webhook and Test Mode end-to-end checks are still required; follow **RAZORPAY_START_HERE.md**. No real funds were charged. No live merchant credentials or real provider Checkout were used in these automated tests.

Flutter/Dart are unavailable in this workspace. Flutter analysis, APK generation and phone/browser execution have not been performed here. The archive contains complete updated source; the existing production command builds the APK using the local Flutter/Android toolchain. Existing private deployment and signing files must be preserved.

Render Free cold starts can delay payment callbacks and scheduled work. The update preserves the current hosting plan and does not promise uninterrupted runtime or zero provider errors. Payment status can be reconciled from Billing if a webhook is delayed or missed.

## Dashboard, More and payment UI update

Removed the administrator welcome and GreetSync promotional cards; the user dashboard retains its compact metrics without introducing a welcome banner. Admin preferences and website policies are now direct sections in More, with no Settings menu entry. User More is labelled More. Both roles use the supplied aikyamaisystems.com privacy and terms URLs. Checkout now uses Pay once/AutoPay selection, explicit activation steps and clearer payment status chips. Admin More includes encrypted merchant setup, with read-only credential verification and clear webhook instructions. Additional tests verify encryption, restart persistence, cached configuration reads, denied business access, rejected keys and blocked account changes during active mandates.
