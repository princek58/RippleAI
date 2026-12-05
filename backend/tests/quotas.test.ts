import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';

import app from '../src/app.js';
import config from '../src/config.js';
import { createDatabase, setDatabase, closeDatabase } from '../src/db/connection.js';
import { createUser, hashPassword, createSession, verifyUserEmail } from '../src/services/auth/authService.js';
import { resetQuotasForTest } from '../src/services/quotas/quotaService.js';
import { resetRateLimiter } from '../src/services/ai/rateLimiter.js';
import { createRawZipBuffer } from './test_helpers.js';

describe('Per-User Production Quotas & Deferred Deploy Flags', () => {
  let tempRoot: string;
  let storageDir: string;
  let tempDir: string;
  let db: Database.Database;

  let origStoragePath: string;
  let origTempStoragePath: string;
  let origQuotas: string | undefined;
  let origMaxProjects: string | undefined;
  let origAiLimit: string | undefined;
  let origEnforced: string | undefined;
  let origEmailReq: string | undefined;
  let origGeminiKey: string | undefined;

  beforeAll(() => {
    origStoragePath = config.storagePath;
    origTempStoragePath = config.tempStoragePath;
    origQuotas = process.env.QUOTAS_ENABLED;
    origMaxProjects = process.env.MAX_PROJECTS_PER_USER;
    origAiLimit = process.env.AI_QUESTIONS_PER_HOUR_PER_USER;
    origEnforced = process.env.ACCOUNTS_ENFORCED;
    origEmailReq = process.env.EMAIL_REQUIRED_AT_SIGNUP;
    origGeminiKey = process.env.GEMINI_API_KEY;

    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ripple-quotas-test-'));
    storageDir = path.join(tempRoot, 'storage');
    tempDir = path.join(tempRoot, 'tmp');
    fs.mkdirSync(storageDir, { recursive: true });
    fs.mkdirSync(tempDir, { recursive: true });
  });

  afterAll(() => {
    config.storagePath = origStoragePath;
    config.tempStoragePath = origTempStoragePath;
    closeDatabase();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {}
  });

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);
    config.storagePath = storageDir;
    config.tempStoragePath = tempDir;
    resetQuotasForTest();
    resetRateLimiter();

    process.env.ACCOUNTS_ENFORCED = 'true';
    process.env.EMAIL_REQUIRED_AT_SIGNUP = 'true';
    process.env.QUOTAS_ENABLED = 'true';
    process.env.MAX_PROJECTS_PER_USER = '5';
    process.env.AI_QUESTIONS_PER_HOUR_PER_USER = '20';
    process.env.GEMINI_API_KEY = 'fake-quota-test-key';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (origQuotas === undefined) delete process.env.QUOTAS_ENABLED;
    else process.env.QUOTAS_ENABLED = origQuotas;
    if (origMaxProjects === undefined) delete process.env.MAX_PROJECTS_PER_USER;
    else process.env.MAX_PROJECTS_PER_USER = origMaxProjects;
    if (origAiLimit === undefined) delete process.env.AI_QUESTIONS_PER_HOUR_PER_USER;
    else process.env.AI_QUESTIONS_PER_HOUR_PER_USER = origAiLimit;
    if (origEnforced === undefined) delete process.env.ACCOUNTS_ENFORCED;
    else process.env.ACCOUNTS_ENFORCED = origEnforced;
    if (origEmailReq === undefined) delete process.env.EMAIL_REQUIRED_AT_SIGNUP;
    else process.env.EMAIL_REQUIRED_AT_SIGNUP = origEmailReq;
    if (origGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGeminiKey;
    closeDatabase();
  });

  async function seedUser(username: string, role: 'user' | 'admin' = 'user') {
    const hash = await hashPassword('QuotaPass123!');
    const user = createUser(username, hash, `${username}@example.com`, db);
    if (role === 'admin') {
      db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
      user.role = 'admin';
    }
    verifyUserEmail(user.id, db);
    const { rawToken } = await createSession(user.id, 'vitest', db);
    return { user, cookie: `ripple_user_session=${rawToken}` };
  }

  function insertProject(ownerId: string | null, isPublic = false, name = 'p') {
    const id = crypto.randomUUID();
    const scanId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO projects (id, name, created_at, size_bytes, file_count, languages, last_scan_at, owner_id, is_public)
       VALUES (?, ?, ?, 10, 1, '["JavaScript"]', ?, ?, ?)`
    ).run(id, name, now, now, ownerId, isPublic ? 1 : 0);
    db.prepare(
      `INSERT INTO scans (id, project_id, started_at, finished_at, status, files_total, files_skipped)
       VALUES (?, ?, ?, ?, 'completed', 1, 0)`
    ).run(scanId, id, now, now);
    db.prepare(
      'INSERT INTO project_ai_settings (project_id, ai_enabled, share_code, updated_at) VALUES (?, 1, 0, ?)'
    ).run(id, now);
    return id;
  }

  it('reads QUOTAS_ENABLED, MAX_PROJECTS_PER_USER, and AI_QUESTIONS_PER_HOUR_PER_USER config defaults & overrides', () => {
    delete process.env.QUOTAS_ENABLED;
    delete process.env.MAX_PROJECTS_PER_USER;
    delete process.env.AI_QUESTIONS_PER_HOUR_PER_USER;
    expect(config.quotasEnabled).toBe(false);
    expect(config.maxProjectsPerUser).toBe(5);
    expect(config.aiQuestionsPerHourPerUser).toBe(20);

    process.env.QUOTAS_ENABLED = 'true';
    process.env.MAX_PROJECTS_PER_USER = '7';
    process.env.AI_QUESTIONS_PER_HOUR_PER_USER = '33';
    expect(config.quotasEnabled).toBe(true);
    expect(config.maxProjectsPerUser).toBe(7);
    expect(config.aiQuestionsPerHourPerUser).toBe(33);
  });

  it('enforces MAX_PROJECTS_PER_USER=5 on upload & github import with 429 + Retry-After, exempts admin and public samples', async () => {
    const alice = await seedUser('quota_alice', 'user');
    const admin = await seedUser('quota_admin', 'admin');
    const zipBuf = createRawZipBuffer([{ name: 'index.js', data: 'export const ok = 1;' }]);

    // Public sample projects owned/visible do NOT consume Alice's private project quota
    insertProject(alice.user.id, true, 'public-sample');

    // Seed 4 private projects for Alice -> 5th private upload still succeeds (201)
    for (let i = 0; i < 4; i++) {
      insertProject(alice.user.id, false, `priv-${i}`);
    }
    const fifthUpload = await request(app)
      .post('/api/projects')
      .set('Cookie', alice.cookie)
      .attach('file', zipBuf, 'fifth.zip');
    expect(fifthUpload.status).toBe(201);

    // 6th ZIP upload fails with uniform 429 + Retry-After
    const blockedUpload = await request(app)
      .post('/api/projects')
      .set('Cookie', alice.cookie)
      .attach('file', zipBuf, 'sixth.zip');
    expect(blockedUpload.status).toBe(429);
    expect(blockedUpload.headers['retry-after']).toBeDefined();
    expect(blockedUpload.body.error).toContain('QUOTA_EXCEEDED');

    // 6th GitHub import also fails with 429 + Retry-After
    const blockedGh = await request(app)
      .post('/api/projects/import-github')
      .set('Cookie', alice.cookie)
      .send({ url: 'https://github.com/octocat/hello-world' });
    expect(blockedGh.status).toBe(429);
    expect(blockedGh.headers['retry-after']).toBeDefined();
    expect(blockedGh.body.error).toContain('QUOTA_EXCEEDED');

    // Admin is exempt even with 5+ private projects
    for (let i = 0; i < 5; i++) {
      insertProject(admin.user.id, false, `admin-priv-${i}`);
    }
    const adminUpload = await request(app)
      .post('/api/projects')
      .set('Cookie', admin.cookie)
      .attach('file', zipBuf, 'admin-sixth.zip');
    expect(adminUpload.status).toBe(201);

    // Turning QUOTAS_ENABLED=false lifts the cap immediately
    process.env.QUOTAS_ENABLED = 'false';
    const liftedUpload = await request(app)
      .post('/api/projects')
      .set('Cookie', alice.cookie)
      .attach('file', zipBuf, 'alice-sixth-off.zip');
    expect(liftedUpload.status).toBe(201);
  });

  it('enforces AI_QUESTIONS_PER_HOUR_PER_USER=20 per user with 429 + Retry-After while exempting admin and public samples', async () => {
    const bob = await seedUser('quota_bob', 'user');
    const carol = await seedUser('quota_carol', 'user');
    const admin = await seedUser('quota_ai_admin', 'admin');

    const bobProj = insertProject(bob.user.id, false, 'bob-proj');
    const carolProj = insertProject(carol.user.id, false, 'carol-proj');
    const pubProj = insertProject(null, true, 'public-demo');
    const adminProj = insertProject(admin.user.id, false, 'admin-proj');

    // Stub Gemini API fetch cleanly offline + use high per-minute burst limit so hourly quota is isolated
    process.env.AI_RATE_PER_MINUTE = '100';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Offline stub answer' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    // Bob sends 20 questions -> all 200 OK
    for (let i = 0; i < 20; i++) {
      const r = await request(app)
        .post(`/api/projects/${bobProj}/chat`)
        .set('Cookie', bob.cookie)
        .send({ message: `Question ${i}`, screen: 'overview' });
      expect(r.status).toBe(200);
    }

    // Bob's 21st question on private project -> 429 + Retry-After + QUOTA_EXCEEDED
    const r21 = await request(app)
      .post(`/api/projects/${bobProj}/chat`)
      .set('Cookie', bob.cookie)
      .send({ message: 'Question 21', screen: 'overview' });
    expect(r21.status).toBe(429);
    expect(Number(r21.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(r21.body.error).toContain('QUOTA_EXCEEDED');

    // Public sample project remains EXEMPT for Bob even after private quota hit
    const pubRes = await request(app)
      .post(`/api/projects/${pubProj}/chat`)
      .set('Cookie', bob.cookie)
      .send({ message: 'Public question', screen: 'overview' });
    expect(pubRes.status).toBe(200);

    // Carol has an independent quota bucket -> 200 OK
    const carolRes = await request(app)
      .post(`/api/projects/${carolProj}/chat`)
      .set('Cookie', carol.cookie)
      .send({ message: 'Carol question 1', screen: 'overview' });
    expect(carolRes.status).toBe(200);

    // Admin is exempt past 20 questions
    for (let i = 0; i < 21; i++) {
      const ar = await request(app)
        .post(`/api/projects/${adminProj}/chat`)
        .set('Cookie', admin.cookie)
        .send({ message: `Admin q ${i}`, screen: 'overview' });
      expect(ar.status).toBe(200);
    }
  });
});
