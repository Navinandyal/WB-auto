# Manual WhatsApp configuration and floating Create Group

Mobile source: **1.0.23+24**.

- WhatsApp configuration now shows **Manual Credential Setup → Enter Credentials** in release APKs as well as debug builds. Previously it was hidden by `kDebugMode`.
- The form includes Meta App ID, WABA ID, Phone Number ID, Business WhatsApp Number, Permanent Access Token, App Secret, Webhook Verify Token and Graph API Version. Existing manually configured accounts use **Edit Manual Credentials**. Saved secrets remain masked and blank secret fields preserve existing values.
- Meta Embedded Signup remains available. An account already connected through Coexistence continues to use **Reconnect with Meta**, preserving its number binding and Business app connection; manual credentials cannot establish or replace Coexistence authorization.
- **Contacts → Groups** now has a bottom-right floating **Create Group** button above the fixed application navigation. It opens the same group editor directly. The previous header button is removed and list padding leaves room for the floating action.

Preserve private configuration and signing files, extract the complete project and run `RUN_PRODUCTION_SETUP.cmd`. To build only the APK using the saved backend deployment, run `RUN_PRODUCTION_SETUP.cmd -SkipRenderDeploy`.

TypeScript checking passed. This update changes Flutter UI only; backend behavior is unchanged from the previously verified release. Flutter/Dart and APK/device testing are unavailable in the editing environment. The ZIP contains source, not a compiled APK. A local Windows Application Control block on Flutter's compiler must still be resolved on the development machine before building an APK.
