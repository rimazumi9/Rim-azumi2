# RIM AZUMI — Backup, Restore & OAuth Setup Guide

## 1. Automated & Manual Backups / Restore
- **Storage path**: `data/backups/` (files named `rim-azumi-backup-<timestamp>.json`).
- **Scheduled backups**: The Express server (`server.ts`) creates an atomic backup automatically **every 6 hours** and retains the latest **15** snapshots.
- **Manual backup (Admin Dashboard)**: Open **Settings → Admin & Moderation Dashboard → Backups → Create Backup**.
- **Atomic restore**: Restoring a backup from the Admin Dashboard first creates a `pre-restore` snapshot inside `data/backups/`, validates the target file path strictly inside `data/backups/` (preventing path traversal), parses JSON integrity, and atomically replaces `data/rim-azumi-db.json` via temporary file rename.
- **Disaster recovery (CLI)**:
  1. Stop the Node server process.
  2. Copy the chosen snapshot from `data/backups/rim-azumi-backup-*.json` to `data/rim-azumi-db.json`.
  3. Restart the server.

## 2. Admin Access & First-Run Claim
- Optional env var in server environment (never commit real secrets):
  - `ADMIN_PASSWORD` (see `.env.example`).
- When no admin exists yet, the first authenticated owner can claim admin access from **Settings → Admin & Moderation Dashboard**. All moderation, ban, verification, role, post-deletion, activity-log, and backup routes enforce server-side RBAC (`admin` / `moderator`).

## 3. OAuth Setup (Google, Facebook, X) & Android Callback
Configure the following **server-only** environment variables (never place secrets in Vite client env or Android APK):
- `APP_URL` — Public HTTPS origin of the backend server.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`
- `X_CLIENT_ID`, `X_CLIENT_SECRET`

### Authorized Redirect URI (Web & Android)
Register this single redirect URI in Google Cloud Console, Meta Developers (Facebook), and X Developer Portal:
```text
${APP_URL}/auth/callback
```

### How Android Chrome Custom Tabs Handoff Works
1. Inside the Android APK, `AuthModal` requests `/api/auth/oauth/<provider>/url?platform=android`.
2. The server builds the provider authorization URL using `state` + PKCE `code_verifier` and opens it in **Android Chrome Custom Tabs** (never WebView, avoiding Google `disallowed_useragent` blocks).
3. After consent, the provider redirects to `${APP_URL}/auth/callback`.
4. The backend creates a **single-use 60-second handoff code** (no raw session token in URLs!) and renders a safe redirect page to:
   ```text
   rimazumi://oauth-callback?code=<one-time-code>&provider=<provider>
   ```
   (or `?error=<reason>` if cancelled/failed).
5. `MainActivity.kt` receives the deep link via `onNewIntent` / `resolveIntentUrl` and safely notifies the app (`rimazumi-oauth` event / query handoff), which exchanges the code over HTTPS via `POST /api/auth/oauth/exchange`.
