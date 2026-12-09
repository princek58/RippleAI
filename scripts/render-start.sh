#!/bin/sh
set -eu

# Render startup wrapper:
# - When LITESTREAM_ENABLED != "true", launches Express directly.
# - When LITESTREAM_ENABLED == "true", validates required env var names,
#   renders a 0600 temp litestream.yml from placeholders, restores SQLite
#   from B2 (fail-closed on unexpected error), verifies integrity, and runs
#   `exec litestream replicate -exec "node backend/dist/server.js"`.

if [ "${LITESTREAM_ENABLED:-false}" != "true" ]; then
  echo "[render-start] LITESTREAM_ENABLED is not 'true'; starting node directly."
  exec node backend/dist/server.js
fi

# Resolve Litestream binary
LITESTREAM_BIN=""
if [ -n "${LITESTREAM_PATH:-}" ] && [ -x "${LITESTREAM_PATH}" ]; then
  LITESTREAM_BIN="${LITESTREAM_PATH}"
elif [ -x "./bin/litestream" ]; then
  LITESTREAM_BIN="./bin/litestream"
elif command -v litestream >/dev/null 2>&1; then
  LITESTREAM_BIN=$(command -v litestream)
else
  echo "[render-start] Fatal: Litestream binary not found at ./bin/litestream or PATH. Run scripts/install-litestream.sh during build." >&2
  exit 1
fi

# Validate required env var names (never log values)
MISSING=""
for VAR_NAME in DB_PATH S3_BUCKET S3_ENDPOINT S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY; do
  eval "VAL=\${$VAR_NAME:-}"
  if [ -z "$VAL" ]; then
    MISSING="${MISSING}${MISSING:+, }${VAR_NAME}"
  fi
done
if [ -n "$MISSING" ]; then
  echo "[render-start] Fatal: Missing required environment variable(s): ${MISSING}" >&2
  exit 1
fi

export S3_REGION="${S3_REGION:-auto}"
export LITESTREAM_REPLICA_PATH="${LITESTREAM_REPLICA_PATH:-litestream/ripple.db}"
export LITESTREAM_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID"
export LITESTREAM_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY"

DB_DIR=$(dirname "$DB_PATH")
mkdir -p "$DB_DIR"

OLD_UMASK=$(umask)
umask 077
CFG_DIR=$(mktemp -d)
CFG_PATH="${CFG_DIR}/litestream.yml"
cat >"$CFG_PATH" <<'YAML'
dbs:
  - path: "${DB_PATH}"
    replicas:
      - type: "s3"
        bucket: "${S3_BUCKET}"
        endpoint: "${S3_ENDPOINT}"
        region: "${S3_REGION}"
        path: "${LITESTREAM_REPLICA_PATH}"
        access-key-id: "${LITESTREAM_ACCESS_KEY_ID}"
        secret-access-key: "${LITESTREAM_SECRET_ACCESS_KEY}"
        sync-interval: "1s"
        snapshot-interval: "24h"
        retention: "72h"
YAML
chmod 600 "$CFG_PATH"
umask "$OLD_UMASK"

echo "[render-start] Restoring SQLite database from Litestream replica if present..."
if ! "$LITESTREAM_BIN" restore -if-db-not-exists -if-replica-exists -config "$CFG_PATH" "$DB_PATH"; then
  rm -rf "$CFG_DIR"
  echo "[render-start] Fatal: Litestream restore failed; refusing to start with an unverified or empty database." >&2
  exit 1
fi

if [ -f "$DB_PATH" ]; then
  echo "[render-start] Verifying restored SQLite database..."
  if ! node scripts/litestream/verify-db.mjs "$DB_PATH"; then
    rm -rf "$CFG_DIR"
    echo "[render-start] Fatal: Database integrity check failed; refusing to start." >&2
    exit 1
  fi
else
  echo "[render-start] No replica found yet (first boot); starting fresh database under replication."
fi

echo "[render-start] Starting Litestream replication wrapping node backend/dist/server.js..."
exec "$LITESTREAM_BIN" replicate -exec "node backend/dist/server.js" -config "$CFG_PATH"
