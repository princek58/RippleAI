-- Migration 013: Scan History Pipeline Support & Fix Archive
-- Additive migration: supports fix survival, finding resolution recording, and fix archiving.

-- 1. Upgrade scan_findings to include resolution_type and finding_id, and decouple resolved_by_fix_id from fixes(id) CASCADE
CREATE TABLE IF NOT EXISTS scan_findings_new (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  finding_id TEXT,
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
  resolution_type TEXT CHECK (resolution_type IS NULL OR resolution_type IN ('fixed_by_applied_fix', 'no_longer_detected')),
  resolved_by_fix_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(scan_id, fingerprint)
);

INSERT INTO scan_findings_new (id, scan_id, project_id, finding_id, fingerprint, rule_id, title, severity, confidence, file_path, line_start, line_end, evidence_json, status_in_scan, resolution_type, resolved_by_fix_id, created_at)
  SELECT id, scan_id, project_id, NULL, fingerprint, rule_id, title, severity, confidence, file_path, line_start, line_end, evidence_json, status_in_scan, NULL, resolved_by_fix_id, created_at FROM scan_findings;

DROP TABLE scan_findings;

ALTER TABLE scan_findings_new RENAME TO scan_findings;

CREATE INDEX IF NOT EXISTS idx_scan_findings_scan_id ON scan_findings(scan_id);
CREATE INDEX IF NOT EXISTS idx_scan_findings_project_fingerprint ON scan_findings(project_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_scan_findings_project_scan ON scan_findings(project_id, scan_id);

-- 2. Add fixes_archive table for preserving fixes whose finding was fixed or removed
CREATE TABLE IF NOT EXISTS fixes_archive (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  finding_id TEXT,
  fingerprint TEXT NOT NULL,
  diff_text TEXT NOT NULL,
  files_json TEXT,
  status TEXT NOT NULL,
  approved_at TEXT,
  applied_at TEXT,
  archived_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fixes_archive_project ON fixes_archive(project_id);
CREATE INDEX IF NOT EXISTS idx_fixes_archive_scan ON fixes_archive(scan_id);
CREATE INDEX IF NOT EXISTS idx_fixes_archive_fingerprint ON fixes_archive(fingerprint);

-- 3. Add applied_at column to fixes table
ALTER TABLE fixes ADD COLUMN applied_at TEXT;
