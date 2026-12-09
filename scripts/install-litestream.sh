#!/bin/sh
set -eu

# Downloads the pinned Linux amd64 Litestream binary into ./bin/litestream
# when LITESTREAM_ENABLED=true, failing closed on missing/mismatched SHA-256.

if [ "${LITESTREAM_ENABLED:-false}" != "true" ]; then
  echo "[install-litestream] LITESTREAM_ENABLED is not 'true'; skipping."
  exit 0
fi

LITESTREAM_VERSION="${LITESTREAM_VERSION:-0.3.13}"
if [ -z "${LITESTREAM_SHA256:-}" ]; then
  echo "[install-litestream] Fatal: LITESTREAM_SHA256 environment variable is required when LITESTREAM_ENABLED=true." >&2
  exit 1
fi

BIN_DIR="./bin"
mkdir -p "$BIN_DIR"

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

ARCHIVE="litestream-v${LITESTREAM_VERSION}-linux-amd64.tar.gz"
URL="https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/${ARCHIVE}"

echo "[install-litestream] Downloading Litestream v${LITESTREAM_VERSION}..."
curl -fsSL "$URL" -o "$TMP_DIR/$ARCHIVE"

COMPUTED_SHA=$(sha256sum "$TMP_DIR/$ARCHIVE" | awk '{print $1}')
if [ "$COMPUTED_SHA" != "$LITESTREAM_SHA256" ]; then
  echo "[install-litestream] Fatal: SHA-256 mismatch for ${ARCHIVE}." >&2
  echo "[install-litestream] Expected: ${LITESTREAM_SHA256}" >&2
  echo "[install-litestream] Computed: ${COMPUTED_SHA}" >&2
  exit 1
fi

tar -xzf "$TMP_DIR/$ARCHIVE" -C "$TMP_DIR"
cp "$TMP_DIR/litestream" "$BIN_DIR/litestream"
chmod +x "$BIN_DIR/litestream"
echo "[install-litestream] Verified checksum and installed $BIN_DIR/litestream."
