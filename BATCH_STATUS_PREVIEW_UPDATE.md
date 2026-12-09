# Scheduled batch totals and personalized message validation

Release: 30 November 2026. Mobile source 1.0.21+22; backend `render-supabase-batch-preview-20261130`.

## What changed

- Scheduled Messages now has **Messages** and **Groups / batches** tabs. Each submission shows the entire batch's total, sent, failed, queued and pending-confirmation counts. Selecting it opens recipient lists with status filters and expandable WhatsApp previews.
- Selected contact-group names are saved as the submission's display label. Multiple selected groups form one deduplicated submission. Later group changes do not change the submitted audience. Older submissions use a generic label; older records without a recognized batch key are shown individually.
- Sent totals include SENT, DELIVERED and READ. API acceptance alone stays pending confirmation. These totals continue to depend on genuine delivery webhooks.
- The composer checks **every selected contact**, including actual name, business details and other body-variable values. The warning lists over-limit contacts, and their previews show the character count and failure reason. The first three preview bubbles prioritize invalid recipients; the warning list covers all invalid recipients.
- Exactly **1,024 body characters is allowed**, with an at-limit warning. Above 1,024 is invalid. This is GreetSync's requested conservative body limit. Spaces, line breaks and Unicode code points count; header, footer and attachment bytes are separate.
- Before committing a submission with invalid messages, the user chooses Edit message or Continue. Continue records invalid recipients as FAILED immediately; valid recipients remain queued. Invalid recipients reserve no sending quota and make no Meta send request. If all messages are invalid, all are recorded as failed and none are queued.
- The backend validates resolved values independently. Direct/older send paths also reject oversized bodies before contacting Meta. Replaying the same request does not duplicate recipients.
- Contacts → Groups: tapping an existing group now opens its editor directly instead of opening a second group-list page. Create Group remains a direct action.

## Install and run

Extract the complete GreetSync folder into your existing project. Preserve your private `.env`, `GREETSYNC_RENDER.local.env`, original auth/encryption keys and Android signing files. Then run from the project folder:

```bat
RUN_PRODUCTION_SETUP.cmd
```

Do not add `-SkipApkBuild` when you want a new APK. Install the APK produced by this command; the old installed APK does not contain these UI changes. The saved Render/Supabase workflow is unchanged. No database restore or new schema is required for these features.

## Traffic and refresh behavior

Batch totals are calculated in PostgreSQL, returning one small summary row per batch. The app does not download thousands of message bodies to calculate totals. Batch and recipient pages default to 50 rows, capped at 100. Preview length checking runs locally and does not call an API per contact. A visible batch list refreshes every 30 seconds only while its current page contains queued/pending messages; pull to refresh is also available. Recipient detail pages check only their loaded message statuses every 30 seconds while visible and awaiting updates; full previews are fetched again only when status/error data changes. Pull to refresh is also available.

## Verification

- Complete backend test suite: 199 passed.
- Focused queue/scaling/length regression run after the final validation changes: 17 passed.
- Additional legacy-batch compatibility checks passed, including legacy request IDs, owner isolation, filtered pagination, exact 1,024 boundary, oversized personalized values and no Meta call on rejection.
- TypeScript checking and production backend build passed.
- Flutter/Dart are unavailable in the editing environment. Flutter tests, analysis, APK compilation and physical-device/real WhatsApp sending were not run here. The added `mobile/test/message_length_test.dart` can be run with `flutter test test/message_length_test.dart` from `mobile` on your Flutter development machine.
