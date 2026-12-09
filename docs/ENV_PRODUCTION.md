# Production Environment Variables Reference

Configure all environment variables via the Render Dashboard (backend) and Cloudflare Pages Dashboard (frontend). Never commit real credentials or `.env` files.

## 1. Core Server & Proxy Routing

- `NODE_ENV` (`production`): Enables production mode, `Secure` session cookies, HSTS on HTTPS, and disables dev mail outbox.
- `PORT` (`4000` or platform injected): Express listen port.
- `TRUST_PROXY` (`true`): Trusts Render/Cloudflare proxy headers (`X-Forwarded-Host`, `X-Forwarded-Proto`).
- `PUBLIC_BASE_URL`: Canonical public site origin used in verification/reset links.
- `CORS_ORIGIN`: Empty when proxying `/api/*` via Cloudflare `_redirects`; otherwise exact frontend origin.
- `JSON_BODY_LIMIT` (`1mb`): Request JSON body cap.
- `MODULE_RULE_GENERIC` (`true`): Enables non-ERP directory module naming.

## 2. Authentication, Access Gate & Quotas

- `ACCOUNTS_ENFORCED` (`true`): Enforces user login and project ownership.
- `SIGNUP_ENABLED` (`true`): Allows new registrations (`false` disables signup).
- `EMAIL_REQUIRED_AT_SIGNUP` (`true`): Requires email verification before uploads, scans, reports, fixes, or AI chat.
- `DISPOSABLE_EMAIL_BLOCK` (`true`): Rejects known disposable email domains.
- `APP_ACCESS_CODE`: Optional shared invite code before login/API access.
- `APP_SESSION_SECRET`: Signing key for access gate cookies.
- `QUOTAS_ENABLED` (`true`): Enforces per-user project and hourly AI limits.
- `MAX_PROJECTS_PER_USER` (`5`): Maximum private projects per non-admin user.
- `AI_QUESTIONS_PER_HOUR_PER_USER` (`20`): Hourly AI chat limit per non-admin user.

## 3. Transactional Email (Brevo)

- `MAIL_DRIVER` (`brevo`): Required in production (`outbox` is rejected when `NODE_ENV=production`).
- `BREVO_API_KEY`: Brevo transactional HTTP API key.
- `MAIL_FROM`: Verified sender email address.
- `MAIL_SENDER_NAME`: Display sender name (`Ripple AI`).

## 4. Database, Litestream & Backblaze B2 Storage

- `LITESTREAM_ENABLED` (`false` by default; set `true` on Render to enable restore + WAL replication).
- `LITESTREAM_VERSION` (`0.3.13`): Pinned Linux amd64 Litestream version installed at build time.
- `LITESTREAM_SHA256`: Required SHA-256 checksum of the official `litestream-v<VERSION>-linux-amd64.tar.gz` release archive when `LITESTREAM_ENABLED=true`.
- `LITESTREAM_REPLICA_PATH` (`litestream/ripple.db`): Prefix in `S3_BUCKET` where Litestream stores snapshots and WAL frames (kept separate from `S3_PREFIX`).
- `DB_PATH`: SQLite path on container disk (e.g. `./backend/data/ripple.db` or `/var/data/ripple.db`).
- `STORAGE_DRIVER` (`s3`): Enables Backblaze B2 object archival/hydration for project source zips.
- `STORAGE_PATH` (`./backend/storage`): Local hydrated file cache path.
- `TEMP_STORAGE_PATH` (`./backend/storage/tmp`): Temporary upload/extraction path.
- `S3_ENDPOINT`: Backblaze B2 S3 endpoint URL.
- `S3_REGION`: Backblaze B2 bucket region.
- `S3_BUCKET`: Private Backblaze B2 bucket name.
- `S3_ACCESS_KEY_ID`: Backblaze B2 key ID (mapped at runtime to `LITESTREAM_ACCESS_KEY_ID`).
- `S3_SECRET_ACCESS_KEY`: Backblaze B2 application key secret (mapped at runtime to `LITESTREAM_SECRET_ACCESS_KEY`).
- `S3_PREFIX` (`prod/`): Key prefix for project source archives inside `S3_BUCKET`.

## 5. AI Providers (Optional)

- `AI_PROVIDER`: `gemini` or `groq`.
- `GEMINI_API_KEY`: Optional Gemini API key.
- `GROQ_API_KEY`: Optional Groq API key.
- `AI_RATE_PER_MINUTE` (`15`): Global rate cap on AI routes.

## 6. Frontend Build (Cloudflare Pages)

- `VITE_API_BASE_URL`: Leave empty when proxying `/api/*` via Cloudflare `_redirects`.
