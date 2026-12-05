# Security Model & Safeguards

## Core Guarantees

- **Zero Arbitrary Code Execution**: Ripple AI never installs, imports, compiles, or runs uploaded code. All dependency graphs, checks, and stack-trace mappings operate strictly via static AST/text analysis.
- **ZIP & Path Safety**: `extractZip()` streams with `yauzl` and enforces single-file limits (5 MB), archive size limits (50 MB), total uncompressed limits (200 MB), max entry limits (5,000), >100:1 compression ratio checks (zip-bomb protection), symlink skipping, case-colliding duplicate rejection, null-byte checks, and canonical `path.resolve` boundary containment.
- **GitHub SSRF Protection**: Repository imports accept strict `https://github.com/<owner>/<repo>` URLs only (rejecting custom ports, userinfo, query strings, fragments, and non-HTTPS schemes) and block HTTP redirects to any non-allowlisted host.
- **Secret Handling**: `.env*` files are redacted in memory before writing to disk (`KEY=` placeholders only). AI chat snippets exclude `.env*` files and drop the entire snippet if private key, cloud key, or token assignment patterns match. Error responses and logs never reflect secret values or internal stack paths.
- **Authentication, Sessions & CSRF**:
  - Passwords hashed with `scrypt` (`N=16384`, `r=8`, `p=1`, constant-time dummy compare).
  - Sessions stored as SHA-256 token hashes inside SQLite and issued with `HttpOnly`, `SameSite=Lax`, and `Secure` (in `NODE_ENV=production`) flags.
  - Email verification and password-reset tokens are single-use SHA-256 digests with IP/user/email rate limits.
  - Global `csrfOriginProtection` validates `Origin`/`Referer` headers on all `POST`, `PUT`, `PATCH`, and `DELETE` routes under `/api/*`.
- **HTTP Hardening**: Emits `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Content-Security-Policy` (strict `default-src 'none'` on API routes), and `Strict-Transport-Security` on HTTPS production traffic; strips `X-Powered-By`.

## Responsible Disclosure

If you discover a security vulnerability in Ripple AI, please report it responsibly by opening a private security advisory on GitHub rather than disclosing exploit details in a public issue before a patch is available.
