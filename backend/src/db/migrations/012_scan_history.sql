-- Migration 012: Scan History Ledger
-- Strictly additive. Retains finding lifecycle across scans.

CREATE TABLE IF NOT EXISTS scan_findings (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  confidence TEXT NOT NULL,
  file_path TEXT,
  line_start INTEGER,
  line_end INTEGER,
  evidence_json TEXT,
  status_in_scan TEXT NOT NULL CHECK (status_in_scan IN ('new', 'still_open', 'fixed', 'regressed')),
  resolved_by_fix_id TEXT REFERENCES fixes(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  UNIQUE(scan_id, fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_scan_findings_scan_id ON scan_findings(scan_id);
CREATE INDEX IF NOT EXISTS idx_scan_findings_project_fingerprint ON scan_findings(project_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_scan_findings_project_scan ON scan_findings(project_id, scan_id);
