import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { verifyDatabaseFile } from './verify-db.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REQUIRED_ENV_NAMES = [
  'DB_PATH',
  'S3_BUCKET',
  'S3_ENDPOINT',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
];

const DEFAULT_START_COMMAND =
  'node -e "process.env.NODE_ENV=\'production\'; import(\'./backend/dist/server.js\');"';

export function redactOutput(text) {
  if (!text || typeof text !== 'string') return '';
  let result = text;

  // Redact known environment variable values
  const sensitiveNames = [
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
    'APP_ACCESS_CODE',
    'APP_SESSION_SECRET',
    'GEMINI_API_KEY',
    'OPENAI_API_KEY',
  ];

  for (const name of sensitiveNames) {
    const val = process.env[name];
    if (val && val.length > 3) {
      result = result.split(val).join('[REDACTED]');
    }
  }

  // Redact URL credentials like https://user:pass@host
  result = result.replace(/:\/\/[^:\s]+:[^@\s]+@/g, '://[REDACTED]:[REDACTED]@');

  return result;
}

export function findLitestreamBinary() {
  if (process.env.LITESTREAM_PATH) {
    return process.env.LITESTREAM_PATH;
  }

  // Check local bin directory
  const localCandidates = [
    path.resolve('./bin/litestream'),
    path.resolve('./bin/litestream.cmd'),
    path.resolve('./bin/litestream.exe'),
  ];
  for (const c of localCandidates) {
    if (fs.existsSync(c)) return c;
  }

  // Fallback to system PATH lookup
  return 'litestream';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runStartWithLitestream() {
  const startCommand = process.env.START_COMMAND || DEFAULT_START_COMMAND;

  // 1. Bypass if LITESTREAM_ENABLED != "true"
  if (process.env.LITESTREAM_ENABLED !== 'true') {
    console.log('[litestream] LITESTREAM_ENABLED is not "true"; starting application without Litestream.');
    console.log(`[litestream] Start command: ${startCommand}`);

    const child = spawn(startCommand, { shell: true, stdio: 'inherit' });

    process.on('SIGINT', () => child.kill('SIGINT'));
    process.on('SIGTERM', () => child.kill('SIGTERM'));

    child.on('exit', (code, signal) => {
      if (signal) {
        process.kill(process.pid, signal);
      } else {
        process.exit(code ?? 0);
      }
    });
    return;
  }

  // 2. Validate required environment variable names (fail-closed, names only)
  const missing = REQUIRED_ENV_NAMES.filter(
    (name) => !process.env[name] || !process.env[name].trim()
  );
  if (missing.length > 0) {
    console.error(`[litestream] Fatal: Missing required environment variable(s): ${missing.join(', ')}`);
    process.exit(1);
  }

  // Ensure default replica path if unset
  if (!process.env.LITESTREAM_REPLICA_PATH || !process.env.LITESTREAM_REPLICA_PATH.trim()) {
    process.env.LITESTREAM_REPLICA_PATH = 'ripple-db';
  }

  const dbPath = process.env.DB_PATH;

  // 3. Render config template to temp file with mode 0600
  const templatePath = path.resolve(__dirname, 'litestream.yml.template');
  if (!fs.existsSync(templatePath)) {
    console.error(`[litestream] Fatal: Template file not found at ${templatePath}`);
    process.exit(1);
  }
  const templateContent = fs.readFileSync(templatePath, 'utf8');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'litestream-cfg-'));
  const configPath = path.join(tempDir, 'litestream.yml');

  // Write template content directly (preserving ${VAR} placeholders for Litestream to expand)
  fs.writeFileSync(configPath, templateContent, { mode: 0o600 });
  try {
    fs.chmodSync(configPath, 0o600);
  } catch {}

  const litestreamBin = findLitestreamBinary();

  // 4. Restore: litestream restore with 3 attempts and backoff (2s, 5s, 10s)
  const backoffs = process.env.LITESTREAM_BACKOFF_MS
    ? process.env.LITESTREAM_BACKOFF_MS.split(',').map((n) => parseInt(n.trim(), 10))
    : [2000, 5000, 10000];

  let restoreSuccess = false;
  let restoreAttempts = 0;

  for (let i = 0; i < 3; i++) {
    restoreAttempts = i + 1;
    console.log(`[litestream] Attempt ${restoreAttempts}/3: Restoring database from replica...`);

    const restoreArgs = [
      'restore',
      '-if-db-not-exists',
      '-if-replica-exists',
      '-config',
      configPath,
      dbPath,
    ];

    const isNodeScript = litestreamBin.endsWith('.mjs') || litestreamBin.endsWith('.js');
    const execFile = isNodeScript ? process.execPath : litestreamBin;
    const finalArgs = isNodeScript ? [litestreamBin, ...restoreArgs] : restoreArgs;

    const proc = spawnSync(execFile, finalArgs, {
      encoding: 'utf8',
      shell: !isNodeScript && process.platform === 'win32',
    });

    const combinedOutput = ((proc.stdout || '') + '\n' + (proc.stderr || '')).trim();
    if (combinedOutput) {
      console.log(redactOutput(combinedOutput));
    }

    if (proc.status === 0) {
      restoreSuccess = true;
      console.log('[litestream] Restore completed successfully (or no replica exists for first deploy).');
      break;
    } else {
      console.warn(`[litestream] Warning: Restore attempt ${restoreAttempts} failed with exit code ${proc.status}.`);
      if (i < 2) {
        const delay = backoffs[i] ?? 2000;
        console.log(`[litestream] Waiting ${delay} ms before retry...`);
        await sleep(delay);
      }
    }
  }

  if (!restoreSuccess) {
    console.error(
      '[litestream] Fatal: Database restore failed after 3 attempts. Fail-closed: refusing to start application with unverified/empty database.'
    );
    process.exit(1);
  }

  // 5. Verify DB file if it exists
  if (fs.existsSync(dbPath)) {
    console.log(`[litestream] Verifying restored database at ${dbPath}...`);
    const verifyResult = verifyDatabaseFile(dbPath);
    if (!verifyResult.ok) {
      console.error(
        `[litestream] Fatal: Restored database failed integrity or migration verification (${verifyResult.error}). Fail-closed: refusing to start application.`
      );
      process.exit(1);
    }
  } else {
    console.log('[litestream] Notice: No database file found on disk after restore (first deploy mode).');
  }

  // 6. Start replication: litestream replicate -exec "<startCommand>" -config <configPath>
  console.log('[litestream] Starting Litestream replication with application execution...');
  const replicateArgs = ['replicate', '-exec', startCommand, '-config', configPath];

  const isReplicateNodeScript = litestreamBin.endsWith('.mjs') || litestreamBin.endsWith('.js');
  const replicateExec = isReplicateNodeScript ? process.execPath : litestreamBin;
  const finalReplicateArgs = isReplicateNodeScript ? [litestreamBin, ...replicateArgs] : replicateArgs;

  const replicateChild = spawn(replicateExec, finalReplicateArgs, {
    stdio: 'inherit',
    shell: !isReplicateNodeScript && process.platform === 'win32',
  });

  process.on('SIGINT', () => replicateChild.kill('SIGINT'));
  process.on('SIGTERM', () => replicateChild.kill('SIGTERM'));

  replicateChild.on('exit', (code, signal) => {
    // Cleanup temporary config directory
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}

    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

// CLI entrypoint
const isDirectRun =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === path.resolve('scripts/litestream/start-with-litestream.mjs') ||
    process.argv[1]?.endsWith('start-with-litestream.mjs'));

if (isDirectRun) {
  runStartWithLitestream().catch((err) => {
    console.error('[litestream] Fatal uncaught error:', redactOutput(err?.message || String(err)));
    process.exit(1);
  });
}
