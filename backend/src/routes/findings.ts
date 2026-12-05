import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getDatabase } from '../db/connection.js';
import { FindingsRepository } from '../db/findingsRepository.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { validate } from '../utils/validation.js';
import { requireAccess } from '../services/auth/access.js';
import { computeFindingFingerprint } from '../services/scanHistory/fingerprint.js';

const router = Router();

const projectIdParamsSchema = z.object({
  id: z.string().uuid({ message: 'Invalid project ID format, must be a UUID' }),
});

const findingIdParamsSchema = z.object({
  id: z.string().uuid({ message: 'Invalid finding ID format, must be a UUID' }),
});

const findingHistoryParamsSchema = z.object({
  id: z.string().uuid({ message: 'Invalid project ID format, must be a UUID' }),
  fingerprint: z.string(),
});

const FINGERPRINT_PATTERN = /^[0-9a-f]{64}$/;

const listFindingsQuerySchema = z.object({
  severity: z.enum(['critical', 'high', 'medium', 'low', 'unknown']).optional(),
  confidence: z.enum(['confirmed', 'likely', 'hypothesis']).optional(),
  verification: z.enum(['not_tested', 'reproduced', 'fix_proposed', 'fix_verified']).optional(),
  rule_id: z.string().optional(),
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

// GET /api/projects/:id/findings - Paginated list of findings with filters
router.get(
  '/projects/:id/findings',
  validate({ params: projectIdParamsSchema, query: listFindingsQuerySchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const { severity, confidence, verification, rule_id, q, page, pageSize } = req.query as any;

    const db = getDatabase();
    const findingsRepo = new FindingsRepository(db);

    const result = findingsRepo.findByProjectId(id, {
      severity,
      confidence,
      verification,
      rule_id,
      q,
      page,
      pageSize,
    });

    if (!result) {
      return sendError(res, 'Project not found', 404);
    }

    // Query scan_findings for these findings in this project
    const findingIds = result.items.map((it) => it.id);
    const scanFindingsMap = new Map<string, any>();
    if (findingIds.length > 0) {
      const placeholders = findingIds.map(() => '?').join(',');
      const sfRows = db
        .prepare(`
          SELECT sf.*
          FROM scan_findings sf
          WHERE sf.project_id = ? AND sf.finding_id IN (${placeholders})
        `)
        .all(id, ...findingIds) as any[];
      for (const row of sfRows) {
        if (row.finding_id) {
          scanFindingsMap.set(row.finding_id, row);
        }
      }
    }

    const enrichedItems = result.items.map((item) => {
      const sf = scanFindingsMap.get(item.id);
      if (!sf) {
        const computed = computeFindingFingerprint({
          rule_id: item.rule_id,
          title: item.title,
          evidence: item.evidence,
        });
        return {
          ...item,
          fingerprint: computed.fingerprint,
          historyStatus: null,
          moved: false,
        };
      }

      let moved = false;
      if (sf.status_in_scan === 'still_open' || sf.status_in_scan === 'regressed') {
        const prevRow = db
          .prepare(`
            SELECT sf_prev.line_start
            FROM scan_findings sf_prev
            JOIN scans s ON sf_prev.scan_id = s.id
            WHERE sf_prev.project_id = ? AND sf_prev.fingerprint = ? AND sf_prev.status_in_scan != 'fixed'
              AND s.id != ?
            ORDER BY s.finished_at DESC, s.started_at DESC, s.id DESC
            LIMIT 1
          `)
          .get(id, sf.fingerprint, sf.scan_id) as { line_start: number | null } | undefined;

        if (prevRow && prevRow.line_start != null && sf.line_start != null && prevRow.line_start !== sf.line_start) {
          moved = true;
        }
      }

      return {
        ...item,
        fingerprint: sf.fingerprint,
        historyStatus: sf.status_in_scan,
        moved,
      };
    });

    return sendSuccess(res, {
      ...result,
      items: enrichedItems,
    });
  }
);

// GET /api/projects/:id/findings/:fingerprint/history - Timeline of a finding across scans
router.get(
  '/projects/:id/findings/:fingerprint/history',
  validate({ params: findingHistoryParamsSchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id, fingerprint } = req.params;

    const db = getDatabase();
    const proj = db.prepare('SELECT id FROM projects WHERE id = ?').get(id);
    if (!proj) {
      return sendError(res, 'Project not found', 404);
    }

    if (!fingerprint || !FINGERPRINT_PATTERN.test(fingerprint)) {
      return sendError(res, 'Invalid fingerprint', 400, 'VALIDATION_ERROR');
    }

    const rows = db
      .prepare(`
        SELECT sf.scan_id as scanId,
               s.started_at as startedAt,
               sf.status_in_scan as status,
               sf.severity as severity,
               sf.line_start as line,
               sf.resolution_type as resolutionType
        FROM scan_findings sf
        JOIN scans s ON sf.scan_id = s.id
        WHERE sf.project_id = ? AND sf.fingerprint = ?
        ORDER BY s.finished_at ASC, s.started_at ASC, s.id ASC
      `)
      .all(id, fingerprint) as Array<{
        scanId: string;
        startedAt: string;
        status: string;
        severity: string;
        line: number | null;
        resolutionType: string | null;
      }>;

    if (rows.length === 0) {
      return sendError(res, 'History not found', 404, 'HISTORY_NOT_FOUND');
    }

    return sendSuccess(res, rows);
  }
);

// GET /api/findings/:id - Details of a single finding with associated nodes
router.get(
  '/findings/:id',
  validate({ params: findingIdParamsSchema }),
  requireAccess('read', 'finding'),
  (req: Request, res: Response) => {
    const { id } = req.params;

    const db = getDatabase();
    const findingsRepo = new FindingsRepository(db);

    const result = findingsRepo.findById(id);
    if (!result) {
      return sendError(res, 'Finding not found', 404);
    }

    return sendSuccess(res, result);
  }
);

// GET /api/projects/:id/summary - Overview KPI and findings breakdown
router.get(
  '/projects/:id/summary',
  validate({ params: projectIdParamsSchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;

    const db = getDatabase();
    const findingsRepo = new FindingsRepository(db);

    const result = findingsRepo.getSummary(id);
    if (!result) {
      return sendError(res, 'Project not found', 404);
    }

    return sendSuccess(res, result);
  }
);

export default router;
