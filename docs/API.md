# REST & Streaming API Overview

All JSON endpoints wrap responses in `{ "data": <payload|null>, "error": <string|null> }`.

## Health & Access
- `GET /api/health` — Backend readiness, uptime, and database check.
- `GET /api/access/status`, `POST /api/access`, `POST /api/access/logout` — Optional shared deployment access code (`APP_ACCESS_CODE`).

## Authentication (`ACCOUNTS_ENFORCED=true`)
- `GET /api/auth/config` — Public auth feature flags (`enforced`, `signupEnabled`, `emailRequired`).
- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`
- `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/password`, `POST /api/auth/email`

## Projects, Graphs & Scans
- `GET /api/projects` — List accessible projects (`owner_id` or `is_public = 1`).
- `POST /api/projects` — Upload ZIP archive (`multipart/form-data`, 50 MB / 5,000 files limits).
- `POST /api/projects/import-github` — Import public `https://github.com/<owner>/<repo>` archive.
- `DELETE /api/projects/:id`, `POST /api/projects/:id/scan`
- `GET /api/projects/:id/files`, `GET /api/projects/:id/summary`, `GET /api/projects/:id/graph`, `GET /api/projects/:id/scans`
- `GET /api/projects/:id/modules`, `GET /api/projects/:id/impact`, `GET /api/projects/:id/impact/module`

## Investigations, Tour, Errors, Fixes, Reports & Docs
- `GET /api/projects/:id/findings`, `GET /api/findings/:id`, `GET /api/findings/:id/history`
- `GET /api/projects/:id/tour`, `POST /api/projects/:id/tour/narrative`
- `POST /api/projects/:id/errors/analyze` — Offline stack-trace parser and finding correlator.
- `GET /api/projects/:id/fixes`, `POST /api/findings/:id/fixes`, `POST /api/fixes/:id/approve`, `POST /api/fixes/:id/reject`, `POST /api/fixes/:id/apply`
- `GET /api/projects/:id/tests`, `GET /api/projects/:id/docs`, `GET /api/projects/:id/reports`, `POST /api/projects/:id/reports`

## AI Assistant (SSE Streaming & Offline Help)
- `GET /api/ai/status`, `GET|PUT /api/projects/:id/ai-settings`
- `GET|DELETE /api/projects/:id/chat/history`
- `POST /api/projects/:id/chat` & `POST /api/projects/:id/chat/stream` — Supports JSON or Server-Sent Events with Gemini/Groq failover and local fallback.
