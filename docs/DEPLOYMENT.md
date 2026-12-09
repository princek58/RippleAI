# Deployment Guide

Ripple AI runs as a static frontend on Cloudflare Pages paired with a single-instance Node backend on Render backed by Backblaze B2 (project ZIP storage and Litestream SQLite WAL backups) and Brevo transactional email. See `docs/ENV_PRODUCTION.md` for all variable names and `docs/deploy/render.yaml.proposed` for the reference Render blueprint.

## 1. Architecture Choice: Same-Origin Proxy via `_redirects`

Configure Cloudflare Pages `frontend/public/_redirects` to proxy `/api/*` requests to your Render backend:

```text
/api/*  https://YOUR-RENDER-SERVICE.onrender.com/api/:splat  200
/*      /index.html                                           200
```

Why proxy instead of cross-origin `VITE_API_BASE_URL`:
- Session cookies (`HttpOnly; SameSite=Lax; Secure`) stay first-party same-origin with zero third-party cookie rejection.
- Keep `VITE_API_BASE_URL` unset in Cloudflare Pages build settings and `CORS_ORIGIN` empty in Render.

## 2. Backend (Render Web Service) Dashboard Settings

Root `render.yaml` stays unchanged; update these **two fields** in the Render Dashboard for your Web Service:

- **Build Command**: `npm ci && sh scripts/install-litestream.sh && npm run build`
- **Start Command**: `sh scripts/render-start.sh`
- **Instances**: Strictly `1` instance (SQLite WAL single-writer model; do not enable autoscaling).
- **Health check path**: `/api/health` (add an external 10–14 minute keep-alive ping to reduce free-tier idle sleeps).

## 3. Enabling Litestream + Backblaze B2 Persistence on Render

Add these environment variable names in Render Dashboard -> Environment (keep secret values only in Render):
- `LITESTREAM_ENABLED`: `true` (default is `false`; when `false`, `scripts/render-start.sh` starts Node normally without Litestream)
- `LITESTREAM_VERSION`: `0.3.13`
- `LITESTREAM_SHA256`: Official SHA-256 digest of `litestream-v0.3.13-linux-amd64.tar.gz` (verified during build; mismatch fails the build)
- `DB_PATH`: `./backend/data/ripple.db` (ephemeral free disk) or `/var/data/ripple.db` (persistent disk)
- `LITESTREAM_REPLICA_PATH`: `litestream/ripple.db` (separate prefix in `S3_BUCKET` from `S3_PREFIX=prod/`)
- `STORAGE_DRIVER`: `s3`
- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PREFIX`
- Auth & Mail: `NODE_ENV=production`, `TRUST_PROXY=true`, `PUBLIC_BASE_URL`, `ACCOUNTS_ENFORCED=true`, `EMAIL_REQUIRED_AT_SIGNUP=true`, `MAIL_DRIVER=brevo`, `BREVO_API_KEY`, `MAIL_FROM`, `APP_SESSION_SECRET`

### Owner Steps to Confirm & Test Persistence on Render
1. Deploy with the two Render commands and environment variables above.
2. Open **Render Logs** during boot and confirm you see:
   - `[install-litestream] Verified checksum and installed ./bin/litestream.` (in build logs)
   - `[render-start] Restoring SQLite database from Litestream replica if present...`
   - Either `No replica found yet (first boot)` (on initial deploy) or `[verify-db] Database integrity check ok` (on subsequent restarts), followed by `Starting Litestream replication wrapping node backend/dist/server.js...`
3. **Restart Test**:
   - Open your live app and sign up with a test account (and/or upload a project).
   - Trigger **Manual Deploy -> Restart / Clear build cache** in Render Dashboard (or wait for container restart).
   - Once healthy again, confirm logs show the restore step ran and log in with that exact account—your user and project remain intact.

### Honest Persistence Limits
- **Single instance only**: SQLite + Litestream does not support multi-instance horizontal scaling.
- **Brief data loss window**: WAL frames sync every `1s`; transactions within the last second before a sudden hard kill (`SIGKILL`) may not be replicated.
- **Free plan sleep still applies**: Render free services still sleep after ~15 minutes without HTTP traffic unless pinged externally.

## 4. Verification

Run the built-in smoke check against your live URL:

```bash
node scripts/smoke-test.mjs --base-url https://<your-pages-domain> --expected-enforced true --check-html
```
