# Admin refresh and report fixes

30 November 2026 · Mobile **1.0.24+25** · Backend `render-supabase-admin-refresh-20261130`

## Navigation and screens

- Persistent navigation is **Home | Business | Template | Packages | More**. Home uses a house icon; More uses a distinct three-dot icon. Contacts and Scheduled messages remain accessible through More and dashboard shortcuts. No side drawer is added.
- The application header reads **GreetSync**, with Admin Console as supporting text. The Home heading is **Admin Dashboard**. The brand banner uses the official GreetSync logo and contains no WishFlow label or unexplained LIVE badge.
- Admin headers, panels, metric cards, badges, tabs, menus, business cards, package cards and action colours derive from the selected application accent. Failure/suspension states retain the theme's error colour. The dashboard banner darkens the selected accent for readable text.
- Home metrics navigate to corresponding modules or filtered results: businesses, pending registrations, contacts, scheduled records and today's message statuses. Business-detail metrics select the corresponding detail tab.
- Template and package screens use the refreshed shared components and tab styling. Package request review retains owner details before an activation decision.
- The avatar menu opens **Admin Profile** directly, without redirecting to More/Settings. The profile role is static information, not a button. Settings is a separate screen with security/biometrics, appearance, website privacy/terms and a theme-coloured logout action. There is no Notifications option inside Settings. The top-level notification inbox remains available.

## Business details

- The business profile, owner information, status, WhatsApp connection and resource totals have a clearer hierarchy. Overview, WhatsApp, Contacts, Templates, Scheduled messages and Activity remain available.
- The top-right three-dot menu contains applicable Suspend/Reactivate, Forgot password / recovery and Refresh actions. Suspend is not exposed on business-list cards or as an inline button above detail tabs. Suspension still requires confirmation.
- Password recovery preserves verified-owner confirmation and the existing one-use, 20-minute temporary password workflow. Credentials are not included in logs or this ZIP.

## Scheduled messages

- A compact filter panel contains business, search and date-range controls. Summary cards show confirmed sent, failed, pending confirmation, scheduled, processing and other totals for the selected scope. Status filters and recipient cards are separated from daily statistics.
- Daily breakdown is collapsible and readable as a vertical list on phones. Dates use IST. Detail pages retain the original message/template preview, owner, recipient, status and delivery information.
- **ACCEPTED is not counted as Sent.** It is reported as pending confirmation. Unknown transport outcomes remain Processing; SENT/DELIVERED/READ count as Sent. No accepted message is automatically sent again by this update.
- Inline media-preview bytes are removed in PostgreSQL before monitor results transfer. Message bodies, variable values, attachment references and original template snapshots remain available for previews.

## Validation findings

- Name validation rejects numbers and unsupported symbols while permitting Unicode letters, combining marks and standard separators. It applies to both the form and backend.
- Email validation now rejects malformed domain labels, repeated dots, invalid local parts and invalid top-level labels. Existing server-side domain resolution checks remain in place.
- The report's example `admin@greetsync.comlocal.com` is syntactically a valid subdomain address. A regex cannot prove that an address exists or belongs to the user. It is not arbitrarily blacklisted; the domain check determines whether the host can be resolved. This update does not add an email-ownership verification service.

## Apply and verify

Preserve your private deployment configuration, original encryption/auth secrets and Android signing files. Extract the complete project, then run from the project directory:

```bat
RUN_PRODUCTION_SETUP.cmd
```

This deploys the backend and builds the new APK using the existing saved workflow. No schema change or database restore is needed for this update. The ZIP contains source code, not a compiled APK. Your earlier local Windows Application Control block on Flutter's compiler must be resolved before that computer can build an APK; this code does not disable or bypass the policy.

Verification completed: **202 backend tests passed**, TypeScript checking passed and the production backend build passed. Tests cover admin authentication/tenant scoping, status counts and pagination, original previews, excluded media bytes, profile names and email syntax. Existing bulk, scheduling, Coexistence and one-time recovery tests also passed.

Flutter/Dart are not installed in the editing environment. Flutter analysis, tests, APK compilation and physical-device UI verification were **not run here**. Added Flutter regression tests cover profile validation and clickable dashboard metrics. On your Flutter machine, from `mobile` run:

```bat
flutter test test/admin_metrics_test.dart test/profile_validation_test.dart test/auth_provider_test.dart
```
