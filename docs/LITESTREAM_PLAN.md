# Litestream + Backblaze B2 Database Persistence Plan (Render)

This plan specifies how Ripple AI persists its SQLite database (`ripple.db`) across container restarts, deploys, and ephemeral disk wipes on Render using Litestream WAL replication backed by Backblaze B2.

## 1. Runtime & Ephemeral Disk Model on Render

- Render builds and runs the backend in a Linux (`linux-amd64`) container.
- On Render free/ephemeral web services without an attached persistent disk, the container filesystem is wiped on every restart, redeploy, crash, or 15-minute idle spin-down.
- `backend/src/db/connection.ts` configures SQLite with:
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA busy_timeout = 5000;`
  - `PRAGMA synchronous = NORMAL;`
- When `LITESTREAM_ENABLED` is unset or `"false"` (default), `scripts/render-start.sh` skips Litestream installation/restore/replication and runs `exec node backend/dist/server.js` directly—identical to local standalone behavior.

## 2. Litestream Binary Installation (`scripts/install-litestream.sh`)

- During the Render build step, `scripts/install-litestream.sh` runs under POSIX `sh` (`set -eu`).
- When `LITESTREAM_ENABLED="true"`:
  - Downloads the pinned Litestream release tarball (`litestream-v${LITESTREAM_VERSION}-linux-amd64.tar.gz`, default pinned `LITESTREAM_VERSION="0.3.13"`) into a temporary directory—no new npm dependencies are added.
  - Verifies the archive SHA-256 digest against the required `LITESTREAM_SHA256` environment variable (`sha256sum`).
  - Fails closed with a non-zero exit code on missing `LITESTREAM_SHA256` or any checksum mismatch.
  - Extracts only the binary to `./bin/litestream` (`chmod +x`).

## 3. Boot Sequence & Fail-Closed Restore (`scripts/render-start.sh`)

When `LITESTREAM_ENABLED="true"`, `scripts/render-start.sh` runs in order:

1. **Validate environment variables (names only, no secret values printed)**:
   - Requires `DB_PATH`, `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
   - Maps `S3_ACCESS_KEY_ID -> LITESTREAM_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY -> LITESTREAM_SECRET_ACCESS_KEY` in process environment.
2. **Generate runtime `litestream.yml` into temp (`0600`)**:
   - Config uses `${...}` env placeholders (`${DB_PATH}`, `${S3_BUCKET}`, `${S3_ENDPOINT}`, `${S3_REGION}`, `${LITESTREAM_REPLICA_PATH}`, `${LITESTREAM_ACCESS_KEY_ID}`, `${LITESTREAM_SECRET_ACCESS_KEY}`) rather than embedding secrets on disk.
   - B2 bucket prefix is separated from project source zip storage (`S3_PREFIX=prod/` vs `LITESTREAM_REPLICA_PATH=litestream/ripple.db`).
   - Sync interval: `1s`; snapshot interval: `24h`; retention: `72h`.
3. **Restore on boot**:
   - Runs `litestream restore -if-db-not-exists -if-replica-exists -config "$CFG" "$DB_PATH"`.
   - **First boot (empty replica)**: `-if-replica-exists` causes `litestream restore` to exit `0` without writing a DB file; the server starts empty and runs SQLite migrations (`_migrations`), which immediately write initial WAL frames replicated to B2.
   - **Unexpected restore failure** (bad credentials, unreachable bucket, HTTP 403/5xx): `litestream restore` exits non-zero; `scripts/render-start.sh` logs an error without secret values and exits non-zero—never starting silently with an empty database.
   - **Integrity verification**: If a DB file is present after restore, `node scripts/litestream/verify-db.mjs "$DB_PATH"` runs `PRAGMA integrity_check` and confirms `_migrations` exists before starting Express.
4. **Replicate & signal forwarding (`SIGTERM`)**:
   - Starts `exec ./bin/litestream replicate -exec "node backend/dist/server.js" -config "$CFG"`.
   - Using `exec` ensures Render `SIGTERM` goes directly to Litestream, which flushes pending WAL frames before forwarding `SIGTERM` to Node.js.

## 4. Database Location, Crashes, and Limitations

- **Recommended `DB_PATH`**:
  - Ephemeral free tier: `./backend/data/ripple.db` or `/tmp/ripple.db`.
  - Paid persistent disk tier: `/var/data/ripple.db`.
- **Single-instance limit**: Strictly `1` backend instance (`SQLite` WAL single-writer model; horizontal scaling is unsupported).
- **Brief data loss window**: Un-checkpointed commits within the `1s` sync interval immediately preceding a hard `SIGKILL` crash can be lost.
- **Deploy overlap**: During zero-downtime rolling deploys, briefly running two containers against the same B2 replica path risks WAL generation divergence; keep Render configured to a single instance and allow the previous instance to stop cleanly before heavy writes.
- **Free plan sleep**: Render free services still sleep after 15 minutes of inactivity unless an external health pinger keeps `/api/health` warm.
