import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getDatabase } from '../db/connection.js';
import { sendError, sendSuccess } from '../utils/response.js';
import { validate } from '../utils/validation.js';
import { TourError } from '../services/tour/errors.js';
import { buildProjectTour } from '../services/tour/tourService.js';
import { buildTourNarrative } from '../services/tour/tourNarrativeService.js';
import {
  ensureProjectFiles,
  StorageUnavailableError,
  ProjectRestoringError,
} from '../services/storage/index.js';
import { requireAccess } from '../services/auth/access.js';
import { requireVerifiedEmail } from '../services/email/verificationPolicy.js';

const router = Router();

const uuidParamSchema = z.object({
  id: z.string().uuid({ message: 'Invalid ID format, must be a UUID' }),
});

const narrativeBodySchema = z.object({
  lang: z
    .enum(['en', 'hi'], {
      errorMap: () => ({ message: 'Invalid lang format, must be "en" or "hi"' }),
    })
    .default('en'),
});

/**
 * GET /api/projects/:id/tour
 * Read-only project tour endpoint returning architecture, journeys, patterns, and walkthrough.
 */
router.get(
  ['/projects/:id/tour', '/:id/tour'],
  validate({ params: uuidParamSchema }),
  requireAccess('read', 'project'),
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();

    const project = db
      .prepare('SELECT id FROM projects WHERE id = ?')
      .get(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const nodeCountRow = db
      .prepare('SELECT COUNT(*) as nodeCount FROM nodes WHERE project_id = ?')
      .get(id) as { nodeCount: number } | undefined;
    if (!nodeCountRow || nodeCountRow.nodeCount === 0) {
      return sendError(res, 'Scan the project first [SCAN_REQUIRED]', 409, 'SCAN_REQUIRED');
    }

    try {
      const status = await ensureProjectFiles(id);
      if (status === 'missing') {
        return sendError(
          res,
          'Project files are missing. Upload the ZIP again [PROJECT_FILES_MISSING]',
          409,
          'PROJECT_FILES_MISSING'
        );
      }
    } catch (err: any) {
      if (err instanceof ProjectRestoringError) {
        res.setHeader('Retry-After', '5');
        return sendError(res, err.message, 503, 'PROJECT_RESTORING');
      }
      if (err instanceof StorageUnavailableError) {
        return sendError(res, err.message, 503, 'STORAGE_UNAVAILABLE');
      }
      return sendError(res, err?.message || 'Storage error', 503, 'STORAGE_UNAVAILABLE');
    }

    try {
      const tour = buildProjectTour(id, { db });
      return sendSuccess(res, tour, 200);
    } catch (err: any) {
      if (err instanceof TourError) {
        if (err.statusCode === 404) {
          return sendError(res, err.message, 404);
        }
        return sendError(res, err.message, err.statusCode, err.code);
      }
      return sendError(res, 'Internal server error', 500);
    }
  }
);

/**
 * POST /api/projects/:id/tour/narrative
 * Evidence-grounded plain language AI walkthrough with automatic offline fallback.
 */
router.post(
  ['/projects/:id/tour/narrative', '/:id/tour/narrative'],
  validate({ params: uuidParamSchema, body: narrativeBodySchema }),
  requireAccess('read', 'project'),
  requireVerifiedEmail,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { lang } = req.body;
    const db = getDatabase();

    const project = db
      .prepare('SELECT id FROM projects WHERE id = ?')
      .get(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const nodeCountRow = db
      .prepare('SELECT COUNT(*) as nodeCount FROM nodes WHERE project_id = ?')
      .get(id) as { nodeCount: number } | undefined;
    if (!nodeCountRow || nodeCountRow.nodeCount === 0) {
      return sendError(res, 'Scan the project first [SCAN_REQUIRED]', 409, 'SCAN_REQUIRED');
    }

    try {
      const status = await ensureProjectFiles(id);
      if (status === 'missing') {
        return sendError(
          res,
          'Project files are missing. Upload the ZIP again [PROJECT_FILES_MISSING]',
          409,
          'PROJECT_FILES_MISSING'
        );
      }
    } catch (err: any) {
      if (err instanceof ProjectRestoringError) {
        res.setHeader('Retry-After', '5');
        return sendError(res, err.message, 503, 'PROJECT_RESTORING');
      }
      if (err instanceof StorageUnavailableError) {
        return sendError(res, err.message, 503, 'STORAGE_UNAVAILABLE');
      }
      return sendError(res, err?.message || 'Storage error', 503, 'STORAGE_UNAVAILABLE');
    }

    try {
      const narrative = await buildTourNarrative(id, lang, { db });
      return sendSuccess(res, narrative, 200);
    } catch (err: any) {
      if (err instanceof TourError) {
        if (err.statusCode === 404) {
          return sendError(res, err.message, 404);
        }
        return sendError(res, err.message, err.statusCode, err.code);
      }
      return sendError(res, 'Internal server error', 500);
    }
  }
);

export default router;
