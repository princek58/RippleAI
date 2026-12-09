import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { describe, it, expect } from 'vitest';
import {
  renderLitestreamYaml,
  validateLitestreamEnv,
  buildLitestreamProcessEnv,
  resolveStartMode,
  evaluateRestoreOutcome,
} from '../../scripts/litestream/config-renderer.mjs';

const REPO_ROOT = path.resolve(__dirname, '../..');

function findPosixSh(): string | null {
  const candidates = process.platform === 'win32'
    ? ['C:\\Program Files\\Git\\bin\\sh.exe', 'sh']
    : ['sh'];
  for (const cand of candidates) {
    try {
      const res = spawnSync(cand, ['-c', 'exit 0'], { encoding: 'utf8' });
      if (res.status === 0) return cand;
    } catch {}
  }
  return null;
}

describe('Litestream Render Integration & Config Renderer', () => {
  it('passes POSIX sh -n syntax checks on scripts/install-litestream.sh and scripts/render-start.sh', () => {
    const shBin = findPosixSh();
    if (!shBin) {
      throw new Error('POSIX sh binary unavailable on host to validate shell syntax');
    }

    for (const rel of ['scripts/install-litestream.sh', 'scripts/render-start.sh']) {
      const scriptPath = path.join(REPO_ROOT, rel);
      expect(fs.existsSync(scriptPath)).toBe(true);
      const raw = fs.readFileSync(scriptPath, 'utf8');
      expect(raw.includes('\r\n')).toBe(false);
      execFileSync(shBin, ['-n', rel], { cwd: REPO_ROOT, encoding: 'utf8' });
    }
  });

  it('renders litestream.yml with env placeholders only and never embeds secret values', () => {
    const canaryKeyId = 'CANARY_KEY_ID_DO_NOT_LEAK_9182';
    const canarySecret = 'CANARY_SECRET_KEY_DO_NOT_LEAK_7766';
    const env = {
      LITESTREAM_ENABLED: 'true',
      DB_PATH: '/tmp/test-ripple.db',
      S3_BUCKET: 'my-test-bucket',
      S3_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
      S3_REGION: 'us-west-004',
      S3_ACCESS_KEY_ID: canaryKeyId,
      S3_SECRET_ACCESS_KEY: canarySecret,
      LITESTREAM_REPLICA_PATH: 'litestream/ripple.db',
    };

    const yaml = renderLitestreamYaml(env);
    expect(yaml).toContain('${DB_PATH}');
    expect(yaml).toContain('${S3_BUCKET}');
    expect(yaml).toContain('${S3_ENDPOINT}');
    expect(yaml).toContain('${S3_REGION}');
    expect(yaml).toContain('${LITESTREAM_REPLICA_PATH}');
    expect(yaml).toContain('${LITESTREAM_ACCESS_KEY_ID}');
    expect(yaml).toContain('${LITESTREAM_SECRET_ACCESS_KEY}');
    expect(yaml).toContain('sync-interval: "1s"');
    expect(yaml).not.toContain(canaryKeyId);
    expect(yaml).not.toContain(canarySecret);
    expect(yaml).not.toContain('my-test-bucket');

    const procEnv = buildLitestreamProcessEnv(env);
    expect(procEnv.LITESTREAM_ACCESS_KEY_ID).toBe(canaryKeyId);
    expect(procEnv.LITESTREAM_SECRET_ACCESS_KEY).toBe(canarySecret);
  });

  it('throws clear missing env variable names without printing secret values', () => {
    const canarySecret = 'SUPER_SECRET_CANARY_VALUE_4455';
    let caught = '';
    try {
      validateLitestreamEnv({
        DB_PATH: '/tmp/a.db',
        S3_SECRET_ACCESS_KEY: canarySecret,
      });
    } catch (err: any) {
      caught = err?.message || String(err);
    }
    expect(caught).toContain('S3_BUCKET');
    expect(caught).toContain('S3_ENDPOINT');
    expect(caught).toContain('S3_ACCESS_KEY_ID');
    expect(caught).not.toContain(canarySecret);
    expect(caught).not.toContain('/tmp/a.db');
  });

  it('selects plain node startup when LITESTREAM_ENABLED is unset or false', () => {
    expect(resolveStartMode({})).toEqual({
      mode: 'plain',
      command: 'node',
      args: ['backend/dist/server.js'],
    });
    expect(resolveStartMode({ LITESTREAM_ENABLED: 'false' })).toEqual({
      mode: 'plain',
      command: 'node',
      args: ['backend/dist/server.js'],
    });
  });

  it('enforces fail-closed restore decision rules (allows first boot, aborts on error or corruption)', () => {
    // First boot: no replica exists yet, litestream exits 0 with no DB on disk
    expect(
      evaluateRestoreOutcome({ exitCode: 0, dbExists: false, verifyOk: false })
    ).toEqual({
      proceed: true,
      reason: 'first_boot_empty_replica',
    });

    // Normal restart: restored DB exists and passed verification
    expect(
      evaluateRestoreOutcome({ exitCode: 0, dbExists: true, verifyOk: true })
    ).toEqual({
      proceed: true,
      reason: 'restored_and_verified',
    });

    // Unexpected restore failure (e.g. bad B2 credentials or network outage): refuse empty start
    const failedRestore = evaluateRestoreOutcome({
      exitCode: 1,
      dbExists: false,
      verifyOk: false,
    });
    expect(failedRestore.proceed).toBe(false);
    expect(failedRestore.reason).toContain('exited with status 1');

    // Corrupt DB file on disk after restore: refuse start
    const corruptDb = evaluateRestoreOutcome({
      exitCode: 0,
      dbExists: true,
      verifyOk: false,
      verifyError: 'INTEGRITY_CHECK_FAILED',
    });
    expect(corruptDb.proceed).toBe(false);
    expect(corruptDb.reason).toContain('INTEGRITY_CHECK_FAILED');
  });

  it('install-litestream.sh skips cleanly when disabled and fails closed when LITESTREAM_SHA256 is missing', () => {
    const shBin = findPosixSh();
    if (!shBin) return;

    const skipped = spawnSync(shBin, ['scripts/install-litestream.sh'], {
      cwd: REPO_ROOT,
      env: { ...process.env, LITESTREAM_ENABLED: 'false' },
      encoding: 'utf8',
    });
    expect(skipped.status).toBe(0);
    expect(skipped.stdout).toContain('skipping');

    const missingSha = spawnSync(shBin, ['scripts/install-litestream.sh'], {
      cwd: REPO_ROOT,
      env: { ...process.env, LITESTREAM_ENABLED: 'true', LITESTREAM_SHA256: '' },
      encoding: 'utf8',
    });
    expect(missingSha.status).not.toBe(0);
    expect(missingSha.stderr).toContain('LITESTREAM_SHA256');
  });

  it('render-start.sh fails closed with variable names only when LITESTREAM_ENABLED=true and env vars are missing', () => {
    const shBin = findPosixSh();
    if (!shBin) return;

    const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ripple-ls-mock-'));
    const mockBin = path.join(tmpBinDir, 'litestream');
    fs.writeFileSync(mockBin, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const canary = 'CANARY_SHELL_SECRET_9911';

    try {
      const res = spawnSync(shBin, ['scripts/render-start.sh'], {
        cwd: REPO_ROOT,
        env: {
          PATH: process.env.PATH || '',
          LITESTREAM_ENABLED: 'true',
          LITESTREAM_PATH: mockBin,
          DB_PATH: path.join(tmpBinDir, 'test.db'),
          S3_SECRET_ACCESS_KEY: canary,
        },
        encoding: 'utf8',
      });
      expect(res.status).not.toBe(0);
      expect(res.stderr).toContain('S3_BUCKET');
      expect(res.stderr).toContain('S3_ENDPOINT');
      expect(res.stderr).toContain('S3_ACCESS_KEY_ID');
      expect(res.stderr).not.toContain(canary);
    } finally {
      fs.rmSync(tmpBinDir, { recursive: true, force: true });
    }
  });
});
