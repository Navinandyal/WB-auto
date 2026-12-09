# Banner-free screens update

Mobile source version: 1.0.27+28.

Removed the large decorated admin header banners across Business, Templates, Packages, More, Reports, Configuration and detail screens using the shared header. Compact titles and header actions remain. Removed the desktop login promotional panel and the gradient banner styling on template counts, scheduled totals and the active billing summary. Message counts, payment status, account warnings, controls and navigation remain available.

Extract over your project while preserving private environment/deployment and Android signing files, then run RUN_PRODUCTION_SETUP.cmd and install the newly built APK. The backend/payment implementation is unchanged from the preceding update.

Verification: reviewed affected shared widgets/call sites, confirmed no remaining gradient banner definitions in screens/widgets and verified archive integrity and manifest. Flutter/Dart are unavailable here, so Flutter analysis, APK building and device rendering were not performed.
