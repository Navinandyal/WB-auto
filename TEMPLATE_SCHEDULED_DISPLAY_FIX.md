# Template and scheduled-message loading fix — 24 October 2026

Scope: only template and scheduled-message reads/previews. Both screenshots show API unavailability, not a layout overflow. The screenshots do not identify the server outage cause.

Template collection reads now omit inline media bytes in PostgreSQL. Opening a template or editing an existing template fetches its full saved media through an authenticated owner-scoped detail route. A failed detail fetch stops navigation/editing rather than editing incomplete data. Scheduled lists omit repeated attachment bytes and duplicate template components when a saved snapshot exists. Single-message detail reads retain the full saved snapshot and media. No stored media/history is deleted; send/approval execution is unchanged.

Extract GreetSync contents over the existing project, preserving private configuration and signing files. Run: cmd.exe /d /c START_GREETSYNC.cmd
Install the generated APK, version 1.0.13+14. Backend release: render-supabase-display-20261024. Both backend and APK must be updated together.

Validation: all 175 backend tests passed, including PostgreSQL projection tests with a 2 MB attachment, preserved body/buttons/handles and original stored media. TypeScript checking and production build passed. Flutter compilation, APK signing/install, phone testing and authenticated production API testing were unavailable here. This change does not claim to resolve an unidentified recurring Render crash; persistent errors require the matching runtime log/reference.
