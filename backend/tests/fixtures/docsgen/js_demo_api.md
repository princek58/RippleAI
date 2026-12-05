# API Reference: demo-erp-sample

HTTP routes found in source files and their frontend callers.

## Endpoints Summary
Found 5 routes across 4 files.

### `backend/routes/fees.js`
- **`GET /`**
  - **Handler**: `backend/routes/fees.js:6`
  - **Frontend calls**: none found

### `backend/routes/login.js`
- **`POST /api/login`**
  - **Handler**: `backend/routes/login.js:5`
  - **Frontend calls**: none found

### `backend/routes/marks.js`
- **`GET /api/marks`**
  - **Handler**: `backend/routes/marks.js:6`
  - **Frontend calls**: 1 call from `frontend/src/components/MarksTable.tsx:7`

### `backend/routes/notices.js`
- **`GET /api/notices`**
  - **Handler**: `backend/routes/notices.js:6`
  - **Frontend calls**: 1 call from `frontend/src/pages/NoticePage.tsx:8`
- **`POST /api/notices`**
  - **Handler**: `backend/routes/notices.js:11`
  - **Frontend calls**: none found

---
Based on a static scan; nothing was run.
