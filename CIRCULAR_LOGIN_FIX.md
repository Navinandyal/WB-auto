# CircularDependencyError on login

Fixed in Android source version 1.0.18+19.

The authentication controller explicitly invalidated `automationsProvider`, while that provider watched `authProvider`. That reverse dependency could throw a Riverpod CircularDependencyError after a successful login response, before the signed-in user was published. The explicit reverse invalidation has been removed. Message history continues to rebuild from authentication changes and retains its existing owner-change cleanup.

Extract this complete ZIP while preserving your private deployment settings, encryption/authentication keys and Android signing files.

Stop the current Flutter run with Ctrl+C, then start a fresh Chrome session:

```bat
cd /d D:\Aikyam\project
RUN_CHROME.cmd https://wb-auto-w6nv.onrender.com
```

Do a full restart; hot reload can retain the old provider graph and error state. Do not change your database password, account password, Supabase policies or Meta permissions to resolve this particular error.

For the phone, build and install the updated APK using the existing command:

```bat
RUN_PRODUCTION_SETUP.cmd
```

The correction is in Flutter. It needs a restarted/rebuilt client; changing the backend alone cannot update an already installed app.

Three Flutter regression scenarios are included for cold login, an observed scheduled-message feed across logout/account switch, and invalid credentials. Run them on your configured Flutter machine:

```bat
cd /d D:\Aikyam\project\mobile
flutter test test/auth_provider_test.dart
```

These new Flutter tests were not executed in the coding environment because Flutter/Dart are unavailable here. No APK was built here. The previous package's 193 passing backend checks relate to unchanged backend code and are not evidence of a native Flutter/device run. The separate Meta domain and real recovery-email configuration steps in LOGIN_AND_META_DOMAIN_FIX.md still apply.
