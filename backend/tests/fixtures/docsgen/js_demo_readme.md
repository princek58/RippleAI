# demo-erp-sample

## Overview
This project has 17 files in 5 areas.

Primary languages: Environment, JavaScript, TypeScript (TSX).

## How to Run
How to run: no run commands were found in the project files.

## Project Areas
- **backend** (10 files): Server handlers and business logic.
- **frontend** (3 files): UI components and pages.
- **config** (3 files): Configuration and environment setup.
- **database** (2 files): Database models and schemas.
- **test** (1 file): Unit and integration tests.

## Environment Variables
| Variable Name | Read In (File:Line) | Declared in Template |
| :--- | :--- | :--- |
| `DB_URL` | `backend/config/db.js:1` | Yes (`.env.example`) |
| `JWT_SECRET` | `backend/config/db.js:2` | Yes (`.env.example`) |

## API Routes
| Method | Path | Handler | Matched Frontend Calls |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | `backend/routes/fees.js:6` | 0 |
| `POST` | `/api/login` | `backend/routes/login.js:5` | 0 |
| `GET` | `/api/marks` | `backend/routes/marks.js:6` | 1 |
| `GET` | `/api/notices` | `backend/routes/notices.js:6` | 1 |
| `POST` | `/api/notices` | `backend/routes/notices.js:11` | 0 |

## Areas to Review
- `env_undeclared`: 6 items may need a look.
- `broken_import`: 2 items may need a look.
- `circular_dependency`: 1 item may need a look.

---
Based on a static scan; nothing was run.
