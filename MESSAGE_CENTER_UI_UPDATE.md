# Message Center and navigation update

30 November 2026 · Mobile source 1.0.22+23 · Backend `render-supabase-message-center-20261130`

## Changes

- **Contacts → Groups → Create Group** is always visible, above the search field. It remains available while group data is loading or an error is displayed. Existing groups still open directly in their editor.
- Group cards have more spacing and clearer member information. The group editor has a name/number search and a bounded, lazily built contact selector. It reads the lightweight audience projection without contact photo payloads.
- Scheduled Messages and Groups / batches share a consistent tab switcher and Message Center dashboard. Batch cards include a sent-progress bar, schedule, audience size and compact status totals. Recipient detail cards have clearer names, status labels and expandable message previews.
- The Message Center shows **complete database totals**: all message records, sent, failed, queued, pending confirmation and other states. Totals do not depend on the number of history rows loaded. Sent includes delivered/read; acceptance alone remains pending confirmation.
- Message history initially requests **50 newest messages**. At the bottom, **+ 50 more messages** appends the next page. The old top-of-list “Load older messages” action is removed. The button disables while loading and disappears at the end.
- Status filters query the complete history on the server, starting a fresh 50-message page for the chosen status. Cursor pagination avoids duplicate rows, and a response from an older filter/account cannot append to a newer one. Freshly created messages appear immediately and reconcile with the first history page.
- The bottom Send button tracks the actual composer route independently from the tab underneath. Home, Contacts, Scheduled and More lose their selection while Send is open; Back/cancel restores the underlying tab. Completing a submission selects Scheduled. Composer entry points from templates, birthday and message details use the same route identity.

## Apply

Extract the complete project over your existing project while preserving private configuration, encryption/auth secrets and Android signing files. From the project directory run:

```bat
RUN_PRODUCTION_SETUP.cmd
```

If the backend has already been deployed from this version and only the APK needs building:

```bat
RUN_PRODUCTION_SETUP.cmd -SkipRenderDeploy
```

The ZIP contains source code, not a compiled APK. Your earlier Windows error, “An Application Control policy has blocked this file,” blocks Flutter's `gen_snapshot.EXE`. That local security-policy block must be resolved before this machine can compile an APK. This update does not disable or bypass Windows security policies.

## Verification

- TypeScript checking passed.
- Complete backend suite: **199 tests passed**, including total counts beyond the first 50 records, tenant isolation, server status filters, cursor pages, batch counts and personalized length validation.
- Production backend build passed.
- Flutter/Dart are not installed in the editing environment. Flutter analysis, widget/unit tests and APK/device testing were **not run here**. New Flutter regression tests cover composer-route selection and 50-row history pagination, including a stale in-flight page during filter changes.

On a Flutter development machine, run from `mobile`:

```bat
flutter test test/message_history_test.dart test/send_navigation_observer_test.dart test/message_length_test.dart test/auth_provider_test.dart
```

No database schema changes or restore are required for this update. Message totals are calculated in PostgreSQL and returned as one small response; personalized previews and media are not fetched to calculate these totals.
