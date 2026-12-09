# Verified More menu update — 1.0.29 (30)

Birthday Automation and Help & Support are absent from the user More menu. FAQ, policies, billing and deactivation remain. Birthday scheduling elsewhere is preserved.

The previous ZIP already excluded these rows; a screenshot containing them does not match that packaged source. This update moves the menu to a single dedicated file, removes the duplicate legacy implementation, performs a clean Flutter build and verifies the menu source before production APK or Chrome builds. It cannot replace an APK already installed on your phone automatically.

1. Extract this complete ZIP and copy its GreetSync contents into your actual project folder, accepting source-file replacement. Preserve private configuration and signing files.
2. From that folder run RUN_PRODUCTION_SETUP.cmd, without -SkipApkBuild. Wait for a successful APK build.
3. Install the newly generated GreetSync-production.apk over your existing app, using the same signing key. Do not uninstall or erase app data.
4. Open More and scroll to the bottom. It must show Version 1.0.29 (30). If another version appears, that device is running a different APK.
5. For Chrome, stop the previous Flutter run, start RUN_CHROME.cmd from this updated folder, and reload the page.

Verified the exported menu source, direct shell import, compatibility export and retained options. The guard also rejects a simulated stale menu containing either removed entry. Flutter/Dart are unavailable here; no APK compilation or device testing was performed.
