export const REQUIRED_LITESTREAM_ENV = [
  'DB_PATH',
  'S3_BUCKET',
  'S3_ENDPOINT',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
];

export const DEFAULT_LITESTREAM_VERSION = '0.3.13';
export const DEFAULT_LITESTREAM_REPLICA_PATH = 'litestream/ripple.db';
export const DEFAULT_S3_REGION = 'auto';

/**
 * Validates that every required Litestream environment variable is non-empty.
 * Returns only variable NAMES in errors—never values.
 */
export function validateLitestreamEnv(env = process.env) {
  const missing = REQUIRED_LITESTREAM_ENV.filter(
    (name) => !env[name] || String(env[name]).trim().length === 0
  );
  if (missing.length > 0) {
    throw new Error(
      `Missing required Litestream environment variable(s): ${missing.join(', ')}`
    );
  }
  return { valid: true, missing: [] };
}

/**
 * Builds the process environment variables passed to `litestream` without
 * embedding credentials directly into config files or logs.
 */
export function buildLitestreamProcessEnv(env = process.env) {
  validateLitestreamEnv(env);
  return {
    ...env,
    S3_REGION: env.S3_REGION && String(env.S3_REGION).trim() ? String(env.S3_REGION).trim() : DEFAULT_S3_REGION,
    LITESTREAM_REPLICA_PATH:
      env.LITESTREAM_REPLICA_PATH && String(env.LITESTREAM_REPLICA_PATH).trim()
        ? String(env.LITESTREAM_REPLICA_PATH).trim()
        : DEFAULT_LITESTREAM_REPLICA_PATH,
    LITESTREAM_ACCESS_KEY_ID: env.S3_ACCESS_KEY_ID,
    LITESTREAM_SECRET_ACCESS_KEY: env.S3_SECRET_ACCESS_KEY,
  };
}

/**
 * Renders the runtime litestream.yml content using ${VAR} placeholders so
 * secret keys never touch disk inside the YAML configuration.
 */
export function renderLitestreamYaml(env = process.env) {
  validateLitestreamEnv(env);
  return [
    'dbs:',
    '  - path: "${DB_PATH}"',
    '    replicas:',
    '      - type: "s3"',
    '        bucket: "${S3_BUCKET}"',
    '        endpoint: "${S3_ENDPOINT}"',
    '        region: "${S3_REGION}"',
    '        path: "${LITESTREAM_REPLICA_PATH}"',
    '        access-key-id: "${LITESTREAM_ACCESS_KEY_ID}"',
    '        secret-access-key: "${LITESTREAM_SECRET_ACCESS_KEY}"',
    '        sync-interval: "1s"',
    '        snapshot-interval: "24h"',
    '        retention: "72h"',
    '',
  ].join('\n');
}

/**
 * Resolves the startup mode strictly from LITESTREAM_ENABLED.
 */
export function resolveStartMode(env = process.env) {
  if (env.LITESTREAM_ENABLED !== 'true') {
    return {
      mode: 'plain',
      command: 'node',
      args: ['backend/dist/server.js'],
    };
  }
  validateLitestreamEnv(env);
  return {
    mode: 'litestream',
    binaryCandidates: [
      env.LITESTREAM_PATH || '',
      './bin/litestream',
      'litestream',
    ].filter(Boolean),
    restoreArgs: ['restore', '-if-db-not-exists', '-if-replica-exists'],
    execTarget: 'node backend/dist/server.js',
  };
}

/**
 * Fail-closed decision helper for post-restore startup safety.
 * First deploy (no replica yet) exits 0 without a DB file on disk and is allowed to boot.
 * Any non-zero restore exit code or corrupt restored DB refuses to start.
 */
export function evaluateRestoreOutcome({ exitCode, dbExists, verifyOk, verifyError }) {
  if (exitCode !== 0) {
    return {
      proceed: false,
      reason: `Litestream restore exited with status ${exitCode}; refusing to start with an unverified or empty database.`,
    };
  }
  if (dbExists && !verifyOk) {
    return {
      proceed: false,
      reason: `Restored database failed verification (${verifyError || 'unknown error'}); refusing to start.`,
    };
  }
  return {
    proceed: true,
    reason: dbExists ? 'restored_and_verified' : 'first_boot_empty_replica',
  };
}
