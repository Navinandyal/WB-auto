# Dashboard, More and payment setup update

Version **1.0.26+27** · backend **render-supabase-more-payment-setup-20261201**.

1. Extract over your existing project, preserving your private deployment configuration, authentication/encryption keys, database and Android signing files.
2. Run `RUN_PRODUCTION_SETUP.cmd` to prepare the new protected payment settings table, publish the backend and build the APK on your computer. Install that newly built APK.
3. Sign in as administrator → **More → Razorpay setup**. Enter your own merchant API key pair and webhook secret, then choose **Verify & save keys**. Secrets are encrypted server-side; the app never receives saved secrets.
4. Copy the displayed webhook URL into Razorpay Dashboard, select the required events shown in the screen and use the same webhook secret. Enable automatic capture and merchant Subscriptions for AutoPay. Test checkout and a recurring charge in Test Mode before using Live Mode. See `RAZORPAY_START_HERE.md`.

The previous payment warning meant the backend configuration was incomplete. This update supplies an admin setup flow; it cannot invent merchant credentials or enable your Razorpay account. Key verification is read-only and never makes a payment. A saved webhook secret does not prove webhook delivery—finish the provider setup and staging test.

The large administrator welcome and GreetSync banner cards have been removed. The user dashboard stays compact. Settings is no longer a separate admin menu option: security/biometric login, appearance, privacy policy, terms and logout are direct sections under More. User More retains its direct account and personalization options. Checkout now clearly separates Pay once and AutoPay, shows activation steps and gives payment history readable status chips.

Both roles open these exact website URLs:

- https://www.aikyamaisystems.com/products/greetsync/privacy-policy
- https://www.aikyamaisystems.com/products/greetsync/terms-and-conditions

Automated backend tests use a mocked Razorpay provider. No real credentials or funds were used. Flutter analysis, APK compilation and device checkout remain to be run on your computer because Flutter is unavailable in this workspace. The ZIP contains complete source, not a prebuilt APK.
