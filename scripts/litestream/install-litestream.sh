#!/usr/bin/env bash
set -euo pipefail

# install-litestream.sh: Installs Litestream binary for Linux (Render build)
# Only runs when LITESTREAM_ENABLED is "true"

if [ "${LITESTREAM_ENABLED:-false}" != "true" ]; then
  echo "[install-litestream] LITESTREAM_ENABLED is not 'true'; skipping Litestream installation."
  exit 0
fi

if [ -z "${LITESTREAM_VERSION:-}" ]; then
  echo "[install-litestream] Fatal: LITESTREAM_VERSION environment variable is required." >&2
  exit 1
fi

if [ -z "${LITESTREAM_SHA256:-}" ]; then
  echo "[install-litestream] Fatal: LITESTREAM_SHA256 environment variable is required." >&2
  exit 1
fi

BIN_DIR="./bin"
mkdir -p "$BIN_DIR"

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

ARCHIVE_NAME="litestream-v${LITESTREAM_VERSION}-linux-amd64.tar.gz"
DOWNLOAD_URL="https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/${ARCHIVE_NAME}"

echo "[install-litestream] Downloading Litestream v${LITESTREAM_VERSION} for linux-amd64..."
curl -fsSL "$DOWNLOAD_URL" -o "$TMP_DIR/$ARCHIVE_NAME"

echo "[install-litestream] Verifying SHA256 checksum..."
COMPUTED_SHA=$(sha256sum "$TMP_DIR/$ARCHIVE_NAME" | awk '{print $1}')

if [ "$COMPUTED_SHA" != "$LITESTREAM_SHA256" ]; then
  echo "[install-litestream] Fatal: SHA256 checksum mismatch for $ARCHIVE_NAME." >&2
  echo "[install-litestream] Expected: $LITESTREAM_SHA256" >&2
  echo "[install-litestream] Computed: $COMPUTED_SHA" >&2
  exit 1
fi

echo "[install-litestream] Checksum verified. Extracting to $BIN_DIR/litestream..."
tar -xzf "$TMP_DIR/$ARCHIVE_NAME" -C "$TMP_DIR"
cp "$TMP_DIR/litestream" "$BIN_DIR/litestream"
chmod +x "$BIN_DIR/litestream"

echo "[install-litestream] Litestream installed successfully to $BIN_DIR/litestream."

