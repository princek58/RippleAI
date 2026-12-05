# Deployment Guide

Ripple AI runs cleanly as a static frontend on Cloudflare Pages paired with a single-instance Node backend on Render backed by Backblaze B2 (storage + Litestream WAL backups) and Brevo transactional email.

## 1. Architecture Choice: Same-Origin Proxy via `_redirects`

Configure Cloudflare Pages `public/_redirects` to proxy `/api/*` requests to your Render backend:

```text
/api/*  https://YOUR-RENDER-SERVICE.onrender.com/api/:splat  200
/*      /index.html                                           200
```

Why proxy instead of cross-origin `VITE_API_BASE_URL`:
- Session cookies (`HttpOnly; SameSite=Lax; Secure`) stay first-party same-origin with zero `SameSite=None` weakening or third-party cookie rejection.
- Keep `VITE_API_BASE_URL` unset in Cloudflare Pages build settings and `CORS_ORIGIN` empty in Render.

## 2. Backend (Render Web Service)

- **Build command**: `npm ci && npm run build:backend`
- **Start command**: `node scripts/litestream/start-with-litestream.mjs`
- **Instances**: Strictly `1` instance (SQLite WAL single-writer model) with a persistent disk mounted at `/var/data`.
- **Health check**: `/api/health` (also recommended on an external 10–14 minute keep-alive ping to prevent cold sleeps).

## 3. Required Production Environment Variables

Configure secrets in the Render dashboard (never commit credentials):
- Core: `NODE_ENV=production`, `TRUST_PROXY=true`, `PUBLIC_BASE_URL=https://<pages-domain>`, `DB_PATH=/var/data/ripple.db`
- Auth & Quotas: `ACCOUNTS_ENFORCED=true`, `EMAIL_REQUIRED_AT_SIGNUP=true`, `DISPOSABLE_EMAIL_BLOCK=true`, `QUOTAS_ENABLED=true`, `MAX_PROJECTS_PER_USER=5`, `AI_QUESTIONS_PER_HOUR_PER_USER=20`
- Mail: `MAIL_DRIVER=brevo`, `BREVO_API_KEY`, `MAIL_FROM`
- Object Storage & Litestream: `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PREFIX=prod/`, `LITESTREAM_REPLICA_PATH=litestream/ripple.db`
- Optional AI: `AI_PROVIDER`, `GEMINI_API_KEY`, `GROQ_API_KEY`

## 4. Verification

After deploying, run the built-in zero-dependency smoke test against your live URL:

```bash
node scripts/smoke-test.mjs --base-url https://<your-pages-domain> --expected-enforced true --check-html
```
