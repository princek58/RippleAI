# Ripple AI Architecture

Ripple AI is a full-stack web application that analyzes source archives and public GitHub repositories via deterministic static analysis without executing uploaded user code.

## System Topology

```
Browser (React 19 + Tailwind CSS + React Flow / ELKjs)
   │
   │  Same-origin HTTP + SSE (/api/*)
   ▼
Express REST API (Node 20 + TypeScript)
   ├── Ingestion & Validation   yauzl ZIP slip/bomb guard, .env redaction, GitHub codeload downloader
   ├── Static Scanners          JS/TS AST (ts-morph / Babel) + Python AST-free tokenizer & resolver
   ├── Graph & Blast Engine     Multi-level L1/L2/L3 graphs, shortest-path Impact traversal, Project Tour
   ├── Hygiene & Security       Circular deps, broken imports, isolated files, env/route/secret checks
   ├── Storage Driver           Local filesystem cache or S3/Backblaze B2 archive persistence + hydration
   └── Persistence              SQLite (WAL mode) with online backup & optional Litestream WAL replication
```

## Storage & Data Persistence

- **Relational State (SQLite)**: Stores `projects`, `scans`, `project_files`, `nodes`, `edges`, `findings`, `scan_findings`, `fixes`, `reports`, `test_runs`, `users`, `sessions`, and `project_chat_messages`.
- **Source Archives**: Extracted project files live under `backend/storage/<projectId>/files` in local development (`STORAGE_DRIVER=local`). When `STORAGE_DRIVER=s3`, source bundles archive to Backblaze B2 (`saveSource`) and rehydrate transparently on demand (`ensureProjectFiles`).
- **Continuous Backups**: Production single-instance deployments pair SQLite WAL mode with Litestream streaming snapshots/WAL frames to S3-compatible object storage (`scripts/litestream/start-with-litestream.mjs`).

## Multi-Level Graph Hierarchy

| Level | Scope | Nodes Shown |
|---|---|---|
| L1 | Architecture Map | Subsystems and topological module clusters |
| L2 | Module Boundary | Functional modules (ERP domains or directory segments for non-ERP repos) |
| L3 | File & Symbol Neighborhood | Source files, API routes, database models, configs, and test files |
| L4 | Evidence Path | Focused subgraph attached to individual static findings |

## Scope and Known Limits

- **Included**: Static AST/text parsing for JS/TS and Python, multi-level dependency graphs, change-impact blast radius, project walkthroughs, stack-trace mapping, patch preview generation, and plain-language documentation drafts.
- **Deliberately Not Supported**: Uploaded code execution, private repository authentication, automatic source patching on disk or GitHub, and local LLM model hosting.
- **Known Limits**: Dynamic runtime imports, external plugin loaders, and runtime-computed URL routes cannot be resolved from static files alone.
