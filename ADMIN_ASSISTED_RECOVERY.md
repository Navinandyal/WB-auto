# One-time administrator-assisted recovery

Release: 26 November 2026. Android source 1.0.20+21; backend render-supabase-recovery-20261126.

## Use it

1. The owner opens **Forgot Password**. The instructions button shows a toast directing them to contact their administrator. No email or SMS is sent.
2. The administrator independently verifies the owner's identity using their established business records/contact process.
3. Open **Admin > Businesses > Business details** and tap the **lock/reset icon** in the top bar. Confirm identity verification.
4. A dialog displays a newly generated temporary password. Share it privately with the verified owner. It is not sent automatically and cannot be displayed again after closing the dialog.
5. The owner enters their registered mobile number, temporary password, new permanent password and confirmation on **Forgot Password**, then taps **Set new password**.
6. A success toast appears. Sign in normally using the new permanent password.

The temporary password is a recovery credential, not a normal Sign In password. It allows only changing the password; it never grants application access by itself.

## Rules

- Valid for **20 minutes** and **one successful reset only**.
- A replacement immediately invalidates previously issued recovery credentials.
- Five incorrect attempts lock that recovery credential. The administrator can issue another after rechecking identity.
- Stored as a salted password hash, not plaintext. Only the issuing authenticated admin receives the generated value; public endpoints never return it.
- Issuance and completion are audited without the temporary or permanent password.
- Existing refresh and biometric credentials are revoked after successful recovery. Existing short-lived access JWTs retain their normal expiry; immediate revocation of all access JWTs is not introduced by this update.
- Account approval/status is preserved. Recovery cannot activate a suspended/pending business or reset an admin through the business recovery endpoint. Disabled businesses are rejected.
- Admin-account recovery continues to use the existing secured server recovery utility, rather than a business administrator resetting another administrator from this screen.

## API

| Route | Access | Behavior |
| --- | --- | --- |
| POST /api/admin/businesses/:id/recovery | Authenticated admin | Requires identityVerified=true; returns a newly generated temporaryPassword once, expiresInSeconds=1200 |
| POST /api/auth/forgot-password/request | Public | Generic administrator-contact instructions; no account lookup or credential disclosure |
| POST /api/auth/forgot-password/reset | Public | Accepts mobile, temporaryPassword, newPassword; atomically consumes the credential and changes the password |

The former email/SMS recovery routes are no longer wired to delivery handlers. Existing route aliases lead to the new admin-assisted flow. Recovery records with the admin-issued prefix use the existing password_reset_requests table; no destructive migration or reseeding is needed. Existing users, credentials, contacts, templates and schedules are preserved. Old clients using resetId/email-code payloads must be updated to this client version.

## Deploy and build

Extract the complete ZIP over your source folder while preserving private .env/configuration, authentication/encryption keys and Android signing files. Run:

```bat
cd /d D:\Aikyam\project
RUN_PRODUCTION_SETUP.cmd
```

After deployment, restart the Chrome client (Ctrl+C first):

```bat
RUN_CHROME.cmd https://wb-auto-w6nv.onrender.com
```

Install the newly built APK for mobile. Resend, SMTP and SMS settings are not required for this recovery flow. The ZIP contains source, not an APK. No production deployment or real password reset was performed in the coding environment.

## Validation

The isolated PostgreSQL tests cover authorization, identity confirmation, accounts without recovery email, hashing, account binding, one-time consumption, reissue, expiry, attempt limits, unchanged passwords for other users and secret-free audit records. Backend regression suite, TypeScript check and production build are checked for the release. Flutter/Dart are unavailable here, so native/web UI compilation and device acceptance remain unverified.
