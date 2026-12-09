# GreetSync — bulk sends and reduced transfer — 27 October 2026

## The two screenshots

Render reports 6.07 GB / 5 GB included bandwidth, including 5.35 GB HTTP responses, and explicitly says the workspace is suspended. Supabase reports 22.637 GB / 5 GB egress; database storage is only 0.212 GB / 0.5 GB. These are network-transfer allowances, not full disk errors. Usage is shared with other services/projects in each respective workspace/organization.

A code update cannot erase metered usage, reset quotas, or lift provider restrictions. This update makes no billing/plan changes. To remain free, the Render allowance must reset (or Render support must restore access). The dashboard states the current suspension; do not repeatedly deploy while it remains suspended. Supabase's displayed grace period is separate: watch its Usage page and keep future usage within the allowance. Reducing new traffic does not subtract previous traffic. There is no promise that any fixed free allowance will support an arbitrary audience size, attachment size or number of users.

Official references:
https://render.com/docs/free
https://supabase.com/docs/guides/platform/manage-your-usage/egress

## Install once hosting access is restored

1. Copy this ZIP's GreetSync folder contents over the existing project. Preserve .env, GREETSYNC_RENDER.local.env, your filled GREETSYNC_DEPLOYMENT.json and all Android signing files. The ZIP omits those private files.
2. Run: cmd.exe /d /c START_GREETSYNC.cmd
3. Install the newly generated GreetSync-production.apk (1.0.14+15). Updating the backend alone does not update an installed APK. The setup verifies release render-supabase-efficient-20261027 before the production APK build. It cannot complete the hosted-deployment verification while Render is suspended.

## Changes

- Dashboard counts read template IDs only, not all template attachments. Account-status queries read ID/status only, not stored profile images.
- Home polling runs every 120 seconds instead of 30. Billing/account status refresh at most every ten minutes through that timer; existing direct refreshes after changes remain. Hidden unvisited tabs are not built just to start their data reads. Resume does not invalidate every content collection more frequently than once per five minutes.
- Templates load saved rows; opening the page no longer automatically syncs Meta. The existing Sync button still refreshes Meta explicitly.
- Scheduled status polling runs while visible every 30 seconds. Details poll a small status endpoint every 30 seconds; full text/diagnostics reload only on status/error/execution-time changes or manual refresh. Details no longer fetch unused template attachment blobs. Newly committed recipient rows still merge immediately into Scheduled.
- Saved message attachments show a load-preview control. Message text/status does not automatically download the full video/PDF/image. Selected local media remains previewable. No saved attachments or history are deleted.
- GET failures with HTTP 502/503/504 use a 30-second availability cooldown instead of each screen immediately trying the same unavailable backend twice. No mutation/send is automatically replayed by this mechanism.
- Successful video/PDF metadata checks are shared for five minutes, keyed by a hash of token, phone, API version, format and media ID, with a maximum of 256 entries. Concurrent checks coalesce. Errors are never cached. Actual sends still require one WhatsApp message API request per recipient.
- Temporary pre-send attachment verification failures may retry with the existing bounded retry counter (maximum three retries). Invalid/wrong-type media is rejected. Recipient marketing-policy failures and uncertain/accepted sends are not automatically resent. Existing pacing, consent, business isolation, package checks and durable/idempotent queue remain.
- Bulk insertion/replay queries return only needed fields instead of returning every saved template snapshot.

## If only some recipients fail

The screenshots identify hosting-quota errors; they do not contain individual Meta error codes. No implementation can promise that every recipient will accept a marketing message. Do not resend the entire 200-recipient audience: already queued jobs survive server sleep and already accepted attempts must not be duplicated.

For a small read-only report using the existing private configuration, run from the project folder:
node tools/bulk-send-report.mjs

It prints status counts and exact Meta failure codes for the latest 200 recipient records, plus failed record IDs. It does not fetch attachments, recipient names, phone numbers or tokens, and sends/changes nothing. This is the latest 200 records across the configured project, not a claim that all 200 belong to one campaign. A specific remaining Meta failure needs its actual error code to diagnose.

## Validation and limitations

All 180 backend tests passed, TypeScript checking passed, and Vite/esbuild production build passed. New tests simulate 200 video-template sends with exactly 200 send calls and one shared metadata check; test concurrent deduplication, token/phone/type isolation, five-minute expiry, bounded pre-send retries, unchanged policy/uncertain-send handling, and sub-256-byte combined status/identity results with multi-megabyte source fields preserved. Existing queue restart/replay/overlap/failure tests pass. The diagnostic report enforces ownership in its message join and bounds output to 200 rows.

These are local tests with simulated Meta responses, not a live 200-message delivery test or a measured production bandwidth guarantee. Flutter analysis, Android APK build/install and phone tests were not available here. Private Render/Supabase accounts were not modified and the provider suspension was not lifted. Free-instance sleep and cold starts remain; the existing best-effort Supabase wake scheduler is unchanged. The code does not purchase or upgrade any plan.
