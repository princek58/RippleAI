# Ripple AI

Static dependency mapping, architectural health checks, blast-radius impact analysis, and evidence-grounded debugging without running untrusted code.

## Features

- **Multi-Language Static Analysis (JS/TS & Python)**: Parses JavaScript/TypeScript via `ts-morph`/Babel and Python modules, imports, environment variables, and Flask/FastAPI/Django routes offline without executing uploaded code.
- **Multi-Level Dependency Graph (L1-L4)**: Inspect high-level subsystems, directory module clusters (`MODULE_RULE_GENERIC`), file/symbol neighborhoods, and finding evidence subgraphs.
- **Blast-Radius Impact Analysis ("Ripple View")**: Trace transitive upstream and downstream impact for individual files, endpoints, configs, or modules.
- **Project Tour & Request Journeys**: Builds an interactive walkthrough showing tech stack inventory, module boundaries, end-to-end client-to-database request paths, and an optional English/Hinglish AI summary.
- **Investigations, Hygiene & Stack Trace Correlator**: Flags `broken_import`, `circular_dependency`, `isolated_file`, `env_undeclared`, `api_unmatched_call`, `secret_pattern`, plus CI/Docker/dependency hygiene issues (with separate **severity**, **confidence**, and **verification** fields) and maps pasted stack traces onto source files.
- **Diff Fix Previews & Reports**: Deterministic patch previews (`backend/storage/patches/`), catalogued test checklists (`not_tested`), plain-language project doc drafts (`README`/`API`/`ENV`), and exportable Markdown reports.
- **Local-First & Deploy-Ready**: Runs standalone with SQLite and local storage, or deploys to Cloudflare Pages and Render with Backblaze B2 (`STORAGE_DRIVER=s3` + Litestream), Brevo transactional email, and optional Gemini/Groq AI failover with offline answers.

## Scope and Limits

- **Deliberately not supported**: No arbitrary code execution or `npm install` on uploads, no private repository credentials or OAuth, no automatic source patching back to GitHub, and no local LLM runner.
- **Known limits**: Dynamic runtime imports, plugin loaders, and runtime-computed route paths remain unresolved in static scans.

## Quick Start

### Prerequisites
- Node.js 20+
- npm 10+

### 1. Install Dependencies
```bash
npm install
```

> **Windows note:** `better-sqlite3` (`13.0.3`, which sets `engines.node >= 22` in its package metadata; root `package.json` sets no `engines` field) requires either prebuilt binaries or Visual Studio with the "Desktop development with C++" workload (`node-gyp`). A currently supported Node.js LTS release (`22 LTS`, matching `>=22`) is recommended so `npm install` / `npm ci` uses prebuilt binaries instead of compiling from source.

### 2. Run Locally (Development)
Start backend (`:4000`) and frontend (`:3000`) in separate terminals:
```bash
npm run dev:backend
npm run dev:frontend
```
Open `http://localhost:3000` in your browser and upload any sample archive from `samples/` (such as `samples/demo-erp-sample.zip` or `samples/python-web-demo-sample.zip`), or import a public `https://github.com/<owner>/<repo>` URL.

### 3. Production Build & Tests
```bash
npm run build
npm test
npm --prefix frontend test
```

Verify a running backend with the built-in smoke suite:
```bash
node scripts/smoke-test.mjs --base-url http://localhost:4000
```

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Static Analysis Rules & Metrics](docs/ANALYSIS_RULES.md)
- [REST & Streaming API Reference](docs/API.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Security Model & Safeguards](docs/SECURITY.md)

## Repository Layout

```text
├── backend/    # Express API, SQLite migrations, static scanners, graph/impact/tour engines
├── frontend/   # React 19 + Vite + Tailwind + React Flow UI
├── shared/     # Shared TypeScript contracts
├── scripts/    # Litestream wrapper, DB backup, smoke check
├── samples/    # Synthetic JS & Python demo archives
├── docs/       # Public documentation
└── LICENSE     # MIT License
```

## License

Released under the [MIT License](LICENSE).
