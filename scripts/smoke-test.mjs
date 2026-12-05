#!/usr/bin/env node
/**
 * scripts/smoke-test.mjs
 *
 * Zero-dependency smoke verification against a running Ripple AI backend (or Cloudflare Pages proxy).
 * Usage:
 *   node scripts/smoke-test.mjs --base-url http://localhost:4100 [--expected-enforced true|false]
 */

function parseArgs(argv) {
  const opts = {
    baseUrl: 'http://localhost:4000',
    expectedEnforced: null,
    checkHtml: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--base-url') opts.baseUrl = (argv[++i] || '').replace(/\/+$/, '');
    else if (a === '--expected-enforced') opts.expectedEnforced = argv[++i];
    else if (a === '--check-html') opts.checkHtml = true;
  }
  return opts;
}

async function runCheck(name, fn) {
  try {
    const detail = await fn();
    console.log(`PASS: ${name} (${detail})`);
    return true;
  } catch (err) {
    console.error(`FAIL: ${name} -> ${err?.message || err}`);
    return false;
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const base = opts.baseUrl;
  const results = [];

  results.push(
    await runCheck('GET /api/health', async () => {
      const res = await fetch(`${base}/api/health`);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!json?.data?.status) throw new Error('Missing data.status');
      const xPowered = res.headers.get('x-powered-by');
      if (xPowered) throw new Error(`Unexpected X-Powered-By: ${xPowered}`);
      return `status=${json.data.status}`;
    })
  );

  results.push(
    await runCheck('Security headers on API', async () => {
      const res = await fetch(`${base}/api/health`);
      const nosniff = res.headers.get('x-content-type-options');
      const xfo = res.headers.get('x-frame-options');
      const csp = res.headers.get('content-security-policy');
      if (nosniff !== 'nosniff') throw new Error(`X-Content-Type-Options=${nosniff}`);
      if (xfo !== 'DENY') throw new Error(`X-Frame-Options=${xfo}`);
      if (!csp || !csp.includes("frame-ancestors 'none'")) throw new Error(`Missing CSP frame-ancestors`);
      return 'nosniff, DENY, CSP ok';
    })
  );

  let enforcedFlag = null;
  results.push(
    await runCheck('GET /api/auth/config', async () => {
      const res = await fetch(`${base}/api/auth/config`);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      enforcedFlag = Boolean(json?.data?.enforced);
      if (opts.expectedEnforced === 'true' && !enforcedFlag) {
        throw new Error('Expected enforced=true, got false');
      }
      if (opts.expectedEnforced === 'false' && enforcedFlag) {
        throw new Error('Expected enforced=false, got true');
      }
      return `enforced=${enforcedFlag}, signup=${json?.data?.signupEnabled}`;
    })
  );

  results.push(
    await runCheck('GET /api/projects authorization check', async () => {
      const res = await fetch(`${base}/api/projects`);
      if (enforcedFlag) {
        if (res.status !== 401) throw new Error(`Expected 401 when enforced, got HTTP ${res.status}`);
        return '401 AUTH_REQUIRED';
      }
      if (res.status !== 200) throw new Error(`Expected 200 when open, got HTTP ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json?.data)) throw new Error('Expected array data');
      return `count=${json.data.length}`;
    })
  );

  results.push(
    await runCheck('CSRF blocks cross-site Origin on mutating endpoint', async () => {
      const res = await fetch(`${base}/api/access`, {
        method: 'POST',
        headers: {
          'Origin': 'https://attacker.invalid',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ code: 'invalid' }),
      });
      if (res.status !== 403) throw new Error(`Expected 403 CSRF_BLOCKED, got HTTP ${res.status}`);
      return '403 CSRF_BLOCKED';
    })
  );

  if (opts.checkHtml) {
    results.push(
      await runCheck('GET / HTML entry & SPA fallback', async () => {
        const res = await fetch(`${base}/`);
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!text.includes('Ripple AI')) throw new Error('Missing Ripple AI title in HTML');
        return '200 HTML ok';
      })
    );
  }

  const passed = results.filter(Boolean).length;
  console.log(`SMOKE_RESULT: ${passed}/${results.length} passed`);
  if (passed !== results.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('SMOKE_FATAL:', err);
  process.exit(1);
});
