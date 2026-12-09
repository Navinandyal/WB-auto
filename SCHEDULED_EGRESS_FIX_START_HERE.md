# Immediate Scheduled Messages and lower database egress

## Install

Copy this ZIP's GreetSync contents into D:\Aikyam\project, replacing source. Preserve .env, GREETSYNC_RENDER.local.env, GREETSYNC_DEPLOYMENT.json and Android signing files. Run:

```bat
cmd.exe /d /c START_GREETSYNC.cmd
```

Install the newly generated GreetSync-production.apk (1.0.11+12). The completed database import is retained. This ZIP is complete source; the Windows command deploys and builds the APK.

## Immediate visibility

Successful Send Now and Schedule API responses include the committed per-recipient automation rows. The app immediately merges these rows into its Scheduled data, clears any old filter and opens Scheduled after the main Send action. It does not wait for another whole-list download to show the new entries. The server lists newest-created entries first so distant-future birthday schedules cannot bury today's new sends.

While Scheduled is visible and the app is in the foreground, status-only polling updates due/pending/recently-sent rows. Status responses contain IDs, status, timestamps and error notes, not template/media/message bodies. Confirmed delivery/read remains based on WhatsApp webhooks. Queued or API-accepted messages are never fabricated as delivered. New entries show immediately after server confirmation; actual send/delivery updates appear on the next status check, not instantaneously before WhatsApp reports them.

## What the screenshot means

The screenshot is Supabase Egress (network data sent), not disk/storage usage. It shows 9.17 GB used against 5 GB included, with most displayed traffic labelled Shared Pooler. Deleting contacts/templates/media would not reverse traffic already counted in this billing cycle. This update deletes no business data or media and does not change your plan.

## Traffic and loading fixes

- Removed the shell's repeating 25-second reload of contacts, templates, WhatsApp account, birthdays and other whole lists. Those lists still load on startup/resume, manual refresh and existing relevant save actions.
- Shell notification/account refresh is now every 30 seconds and pauses in the background. It no longer reloads all automation bodies every eight seconds. Cached scheduled data remains available for notification alarms.
- Scheduled status checks run only while that tab is active. They fetch status fields for tracked IDs in batches up to 500 instead of downloading the full history and media on every check. Manual pull-to-refresh still reloads history to discover changes created by another device; newly created messages from this device merge immediately.
- PostgreSQL projections remove inline greetsync_media_preview bytes before list/worker data crosses the Supabase pooler. Removing it after downloading would not save pooler egress. Historical text/buttons/location data remain; original stored preview bytes remain available in their records.
- Automation lists use their historical snapshot and avoid fetching another copy of the same template components when that snapshot exists.
- Birthday name lookups fetch only template IDs/names for the relevant business. Birthday automation summaries no longer fetch unused template snapshots.

These changes target identified repeated reads and large payloads. Actual savings depend on message/media sizes and usage; no live bandwidth quota or speed guarantee is claimed. Render Free still sleeps after 15 idle minutes; the existing 20-minute Supabase wake schedule remains. Initial cold starts and external outages can still cause delays.

Official reference: https://supabase.com/docs/guides/platform/manage-your-usage/egress

## Verification

Backend tests include a real PostgreSQL projection fixture with a 2 MB inline preview: returned list/status data excludes the preview while the database retains it. Other tests check per-recipient confirmed IDs/statuses, business ownership, webhook status updates, and invalid status-query IDs. The existing 200-recipient durable queue/restart/replay/failure tests remain in place.

Backend TypeScript/production builds are checked. Mobile/Riverpod changes were reviewed but not compiled or exercised on an actual phone in this environment. Native Windows setup and signed APK building run on your computer. After deploying, verify a two-contact schedule/send, then observe statuses in Scheduled; inspect Supabase egress over the following usage period, not by expecting the already-used counter to decrease.
