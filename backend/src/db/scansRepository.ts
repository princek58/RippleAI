import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type { Scan } from '../types.js';
import type { GraphNode, GraphEdge } from '../analysis/graphBuilder/types.js';
import { computeFindingFingerprint } from '../services/scanHistory/fingerprint.js';
import { diffScans } from '../services/scanHistory/diffEngine.js';
import type { ScanFindingLedgerItem } from '../services/scanHistory/types.js';

export interface CreateScanInput {
  id: string;
  project_id: string;
  started_at: string;
  status: string;
  files_total?: number;
  files_skipped?: number;
  notes?: string | null;
}

export interface CompleteScanInput {
  finished_at: string;
  status: 'completed' | 'failed';
  files_total: number;
  files_skipped: number;
  notes: string | null;
}

export class ScansRepository {
  constructor(private db: Database.Database) {}

  create(input: CreateScanInput): Scan {
    const stmt = this.db.prepare(`
      INSERT INTO scans (id, project_id, started_at, status, files_total, files_skipped, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      input.id,
      input.project_id,
      input.started_at,
      input.status,
      input.files_total ?? 0,
      input.files_skipped ?? 0,
      input.notes ?? null
    );

    return {
      id: input.id,
      project_id: input.project_id,
      started_at: input.started_at,
      finished_at: null,
      status: input.status,
      files_total: input.files_total ?? 0,
      files_skipped: input.files_skipped ?? 0,
      notes: input.notes ?? null,
    };
  }

  update(id: string, input: CompleteScanInput): void {
    const stmt = this.db.prepare(`
      UPDATE scans
      SET status = ?, finished_at = ?, files_total = ?, files_skipped = ?, notes = ?
      WHERE id = ?
    `);

    stmt.run(
      input.status,
      input.finished_at,
      input.files_total,
      input.files_skipped,
      input.notes,
      id
    );
  }

  findById(id: string): Scan | undefined {
    const stmt = this.db.prepare('SELECT * FROM scans WHERE id = ?');
    return stmt.get(id) as Scan | undefined;
  }

  findByProjectId(projectId: string): Scan[] {
    const stmt = this.db.prepare('SELECT * FROM scans WHERE project_id = ? ORDER BY started_at DESC');
    return stmt.all(projectId) as Scan[];
  }

  /**
   * Replaces the graph and findings for a project atomically inside a single transaction.
   * Records scan findings ledger, diff against previous completed scan, handles fix survival
   * and archiving, and enforces scan retention (last 10 completed scans).
   */
  saveGraphTransaction(
    projectId: string,
    scanId: string,
    nodes: GraphNode[],
    edges: GraphEdge[],
    scanUpdate: CompleteScanInput,
    findings: any[] = []
  ): Scan {
    const deleteFindings = this.db.prepare('DELETE FROM findings WHERE project_id = ?');
    const deleteEdges = this.db.prepare('DELETE FROM edges WHERE project_id = ?');
    const deleteNodes = this.db.prepare('DELETE FROM nodes WHERE project_id = ?');
    const deleteTestRuns = this.db.prepare('DELETE FROM test_runs WHERE project_id = ?');

    const insertNode = this.db.prepare(`
      INSERT INTO nodes (
        id, project_id, scan_id, type, level, parent_id,
        label, path, line_start, line_end, language, meta_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertEdge = this.db.prepare(`
      INSERT INTO edges (
        id, project_id, scan_id, source_id, target_id,
        relation, status, confidence, evidence_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertFinding = this.db.prepare(`
      INSERT INTO findings (
        id, project_id, scan_id, rule_id, title, summary,
        severity, confidence, verification, evidence_json,
        node_ids_json, likely_cause, not_confirmed, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertTestRun = this.db.prepare(`
      INSERT INTO test_runs (id, project_id, scan_id, name, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const updateScanStmt = this.db.prepare(`
      UPDATE scans
      SET status = ?, finished_at = ?, files_total = ?, files_skipped = ?, notes = ?
      WHERE id = ?
    `);

    const updateProjectLastScan = this.db.prepare(`
      UPDATE projects
      SET last_scan_at = ?
      WHERE id = ?
    `);

    const getPreviousScan = this.db.prepare(`
      SELECT id FROM scans
      WHERE project_id = ? AND status = 'completed' AND id != ?
      ORDER BY finished_at DESC, started_at DESC, id DESC
      LIMIT 1
    `);

    const getScanFindings = this.db.prepare(`
      SELECT * FROM scan_findings WHERE scan_id = ? AND status_in_scan != 'fixed'
    `);

    const getPreviouslyFixedFPs = this.db.prepare(`
      SELECT DISTINCT fingerprint FROM scan_findings
      WHERE project_id = ? AND status_in_scan = 'fixed'
    `);

    const getProjectFixes = this.db.prepare(`
      SELECT f.id, f.diff_text, f.files_json, f.status, f.approved_at, f.applied_at,
             fd.id as finding_id, fd.rule_id, fd.title, fd.severity, fd.confidence,
             fd.evidence_json
      FROM fixes f
      JOIN findings fd ON f.finding_id = fd.id
      WHERE fd.project_id = ?
    `);

    const insertScanFinding = this.db.prepare(`
      INSERT INTO scan_findings (
        id, scan_id, project_id, finding_id, fingerprint, rule_id, title,
        severity, confidence, file_path, line_start, line_end, evidence_json,
        status_in_scan, resolution_type, resolved_by_fix_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertFix = this.db.prepare(`
      INSERT INTO fixes (id, finding_id, diff_text, files_json, status, approved_at, applied_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertFixArchive = this.db.prepare(`
      INSERT INTO fixes_archive (
        id, project_id, scan_id, finding_id, fingerprint, diff_text,
        files_json, status, approved_at, applied_at, archived_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const getCompletedScansForRetention = this.db.prepare(`
      SELECT id FROM scans
      WHERE project_id = ? AND status = 'completed'
      ORDER BY finished_at DESC, started_at DESC, id DESC
    `);

    const deleteScanStmt = this.db.prepare(`
      DELETE FROM scans WHERE id = ?
    `);

    const tx = this.db.transaction(() => {
      if (scanUpdate.status !== 'completed') {
        updateScanStmt.run(
          scanUpdate.status,
          scanUpdate.finished_at,
          scanUpdate.files_total,
          scanUpdate.files_skipped,
          scanUpdate.notes,
          scanId
        );
        return;
      }

      const now = new Date().toISOString();

      // 1. Retrieve previous completed scan ledger before deleting current data
      const prevScanRow = getPreviousScan.get(projectId, scanId) as { id: string } | undefined;
      let previousLedger: ScanFindingLedgerItem[] = [];
      if (prevScanRow) {
        previousLedger = getScanFindings.all(prevScanRow.id) as ScanFindingLedgerItem[];
      }

      // 2. Retrieve previously fixed fingerprints across retained scans for regression detection
      const fixedRows = getPreviouslyFixedFPs.all(projectId) as Array<{ fingerprint: string }>;
      const previouslyFixedFingerprints = new Set(fixedRows.map((r) => r.fingerprint));

      // 3. Capture existing fixes and their fingerprints before findings are deleted
      const existingFixRows = getProjectFixes.all(projectId) as any[];
      const capturedFixes: Array<{
        id: string;
        finding_id: string;
        diff_text: string;
        files_json: string;
        status: string;
        approved_at: string | null;
        applied_at: string | null;
        fingerprint: string;
        isApplied: boolean;
      }> = [];
      const appliedFixFingerprints = new Set<string>();

      for (const fixRow of existingFixRows) {
        const fpRes = computeFindingFingerprint({
          rule_id: fixRow.rule_id,
          title: fixRow.title,
          severity: fixRow.severity,
          confidence: fixRow.confidence,
          evidence_json: fixRow.evidence_json,
        });

        const isApplied = Boolean(
          fixRow.applied_at ||
          fixRow.status === 'applied' ||
          (fixRow.status === 'approved' && fixRow.approved_at)
        );

        if (isApplied) {
          appliedFixFingerprints.add(fpRes.fingerprint);
        }

        capturedFixes.push({
          id: fixRow.id,
          finding_id: fixRow.finding_id,
          diff_text: fixRow.diff_text,
          files_json: fixRow.files_json,
          status: fixRow.status,
          approved_at: fixRow.approved_at ?? null,
          applied_at: fixRow.applied_at ?? null,
          fingerprint: fpRes.fingerprint,
          isApplied,
        });
      }

      // 4. Delete previous findings, edges, nodes, and test_runs
      deleteFindings.run(projectId);
      deleteEdges.run(projectId);
      deleteNodes.run(projectId);
      deleteTestRuns.run(projectId);

      // 5. Insert new nodes
      for (const node of nodes) {
        insertNode.run(
          node.id,
          node.project_id,
          node.scan_id,
          node.type,
          node.level,
          node.parent_id ?? null,
          node.label,
          node.path,
          node.line_start ?? null,
          node.line_end ?? null,
          node.language ?? null,
          node.meta_json ?? null
        );
      }

      // 6. Insert new edges
      for (const edge of edges) {
        insertEdge.run(
          edge.id,
          edge.project_id,
          edge.scan_id,
          edge.source_id,
          edge.target_id,
          edge.relation,
          edge.status,
          edge.confidence,
          edge.evidence_json ?? null
        );
      }

      // 7. Insert new findings & build current ledger
      const currentLedger: ScanFindingLedgerItem[] = [];
      const currentFindingsByFingerprint = new Map<
        string,
        Array<{ finding: any; filePath: string | null; lineStart: number | null; lineEnd: number | null }>
      >();

      for (const finding of findings) {
        insertFinding.run(
          finding.id,
          finding.project_id,
          finding.scan_id,
          finding.rule_id,
          finding.title,
          finding.summary,
          finding.severity,
          finding.confidence,
          finding.verification,
          finding.evidence_json ?? null,
          finding.node_ids_json ?? null,
          finding.likely_cause ?? null,
          finding.not_confirmed ?? null,
          finding.created_at || now
        );

        const fpResult = computeFindingFingerprint(finding);

        let filePath = finding.file_path || null;
        let lineStart = finding.line_start ?? null;
        let lineEnd = finding.line_end ?? lineStart;

        if (finding.evidence_json) {
          try {
            const ev = JSON.parse(finding.evidence_json);
            const first = Array.isArray(ev) ? ev[0] : ev;
            if (first) {
              if (!filePath && (first.file || first.path)) filePath = first.file || first.path;
              if (lineStart === null) {
                if (typeof first.line_start === 'number') lineStart = first.line_start;
                else if (typeof first.line === 'number') lineStart = first.line;
              }
              if (lineEnd === null) {
                if (typeof first.line_end === 'number') lineEnd = first.line_end;
                else if (typeof first.lineEnd === 'number') lineEnd = first.lineEnd;
                else lineEnd = lineStart;
              }
            }
          } catch {}
        }

        const findingEntry = { finding, filePath, lineStart, lineEnd };
        const existingList = currentFindingsByFingerprint.get(fpResult.fingerprint);
        if (existingList) {
          existingList.push(findingEntry);
        } else {
          currentFindingsByFingerprint.set(fpResult.fingerprint, [findingEntry]);
        }

        currentLedger.push({
          fingerprint: fpResult.fingerprint,
          rule_id: finding.rule_id,
          title: finding.title,
          severity: finding.severity,
          confidence: finding.confidence,
          file_path: filePath,
          line_start: lineStart,
          line_end: lineEnd,
          evidence_json: finding.evidence_json ?? null,
        });
      }

      // 8. Diff scans
      const diffResult = diffScans(
        previousLedger.length > 0 ? previousLedger : null,
        currentLedger,
        { previouslyFixedFingerprints },
        { appliedFixFingerprints }
      );

      // 9. Insert rows into scan_findings
      const currentDiffItems = [
        ...diffResult.new,
        ...diffResult.stillOpen,
        ...diffResult.regressed,
      ];

      const insertedFingerprints = new Set<string>();

      for (const item of currentDiffItems) {
        if (insertedFingerprints.has(item.fingerprint)) continue;
        insertedFingerprints.add(item.fingerprint);

        const list = currentFindingsByFingerprint.get(item.fingerprint);
        const primaryFinding = list ? list[0] : null;

        insertScanFinding.run(
          crypto.randomUUID(),
          scanId,
          projectId,
          primaryFinding?.finding.id ?? null,
          item.fingerprint,
          item.ruleId,
          item.title,
          item.severity,
          primaryFinding?.finding.confidence ?? 'medium',
          primaryFinding?.filePath ?? item.filePath,
          primaryFinding?.lineStart ?? item.lineStart,
          primaryFinding?.lineEnd ?? item.lineStart,
          primaryFinding?.finding.evidence_json ?? null,
          item.status,
          null,
          null,
          now
        );
      }

      for (const fixedItem of diffResult.fixed) {
        if (insertedFingerprints.has(fixedItem.fingerprint)) continue;
        insertedFingerprints.add(fixedItem.fingerprint);

        const matchingFix = capturedFixes.find(
          (f) => f.fingerprint === fixedItem.fingerprint && f.isApplied
        );

        insertScanFinding.run(
          crypto.randomUUID(),
          scanId,
          projectId,
          null,
          fixedItem.fingerprint,
          fixedItem.ruleId,
          fixedItem.title,
          fixedItem.severity,
          'medium',
          fixedItem.filePath,
          fixedItem.lineStart,
          fixedItem.lineStart,
          null,
          'fixed',
          fixedItem.resolutionType ?? 'no_longer_detected',
          matchingFix?.id ?? null,
          now
        );
      }

      // 10. Fix survival & archiving
      for (const capturedFix of capturedFixes) {
        const matchingNewFindings = currentFindingsByFingerprint.get(capturedFix.fingerprint);
        if (matchingNewFindings && matchingNewFindings.length > 0) {
          // Re-link surviving fix to the new finding ID
          const newFindingId = matchingNewFindings[0].finding.id;
          insertFix.run(
            capturedFix.id,
            newFindingId,
            capturedFix.diff_text,
            capturedFix.files_json,
            capturedFix.status,
            capturedFix.approved_at,
            capturedFix.applied_at
          );
        } else {
          // Problem disappeared: archive fix into fixes_archive
          insertFixArchive.run(
            capturedFix.id,
            projectId,
            scanId,
            capturedFix.finding_id,
            capturedFix.fingerprint,
            capturedFix.diff_text,
            capturedFix.files_json,
            capturedFix.status,
            capturedFix.approved_at,
            capturedFix.applied_at,
            now
          );
        }
      }

      // 11. Insert test runs for test file nodes
      const testNodes = nodes.filter((n) => n.type === 'test' && n.level === 3);
      for (const testNode of testNodes) {
        insertTestRun.run(
          crypto.randomUUID(),
          projectId,
          scanId,
          testNode.path,
          'not_run',
          now
        );
      }

      // 12. Update scan status & project last_scan_at
      updateScanStmt.run(
        scanUpdate.status,
        scanUpdate.finished_at,
        scanUpdate.files_total,
        scanUpdate.files_skipped,
        scanUpdate.notes,
        scanId
      );

      updateProjectLastScan.run(scanUpdate.finished_at, projectId);

      // 13. Retention enforcement: keep only the last 10 completed scans per project
      const allCompleted = getCompletedScansForRetention.all(projectId) as Array<{ id: string }>;
      if (allCompleted.length > 10) {
        const toDelete = allCompleted.slice(10);
        for (const s of toDelete) {
          deleteScanStmt.run(s.id);
        }
      }
    });

    tx();

    return this.findById(scanId)!;
  }
}
