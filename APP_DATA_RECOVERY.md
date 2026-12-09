# App data recovery

The app could retain an initial API error after the backend recovered. Scheduled polling returned early when there were no loaded rows; Home reused the failed provider future. Both paths now retry failed loads while foregrounded. Successful collections are not periodically downloaded again. Notification-registration failure no longer aborts startup data refresh. No message mutation is automatically repeated.

Extract over the project while preserving private configuration and signing files. Run `cmd.exe /d /c START_GREETSYNC.cmd` and install the newly generated APK (1.0.12+13). Existing APK installations do not receive source changes automatically.

Validation: source changes reviewed; native Flutter analysis, Android build and phone recovery testing were not available in this environment. This repairs client recovery, not an unidentified server-side API failure. If data still fails, report the screen, exact error and request reference.
