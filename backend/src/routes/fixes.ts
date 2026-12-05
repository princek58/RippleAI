import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import config from '../config.js';
import { getDatabase } from '../db/connection.js';
import { FixesRepository } from '../db/fixesRepository.js';
import { ProjectsRepository } from '../db/projectsRepository.js';
import { generateFixForFinding } from '../services/fixGenerator.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { validate } from '../utils/validation.js';
import {
  ensureProjectFiles,
  recordOverlay,
  StorageUnavailableError,
  ProjectRestoringError,
} from '../services/storage/index.js';
import { requireAccess } from '../services/auth/access.js';
import { requireVerifiedEmail } from '../services/email/verificationPolicy.js';

const router = Router();

const uuidParamSchema = z.object({
  id: z.string().uuid({ message: 'Invalid ID format, must be a UUID' }),
});

const listProjectFixesQuerySchema = z.object({
  status: z.enum(['proposed', 'approved', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

// POST /api/findings/:id/fixes - Generate or return existing proposed fix
router.post(
  '/findings/:id/fixes',
  validate({ params: uuidParamSchema }),
  requireAccess('write', 'finding'),
  requireVerifiedEmail,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const fixesRepo = new FixesRepository(db);

    const finding = db.prepare('SELECT * FROM findings WHERE id = ?').get(id) as any;
    if (!finding) {
      return sendError(res, 'Finding not found', 404);
    }

    try {
      const status = await ensureProjectFiles(finding.project_id);
      if (status === 'missing') {
        return sendError(
          res,
          'Project files are missing. Upload the ZIP again',
          409,
          'PROJECT_FILES_MISSING'
        );
      }
    } catch (err: any) {
      if (err instanceof ProjectRestoringError) {
        res.setHeader('Retry-After', err.retryAfter.toString());
        return sendError(res, err.message, 503, 'PROJECT_RESTORING');
      }
      if (err instanceof StorageUnavailableError) {
        return sendError(res, err.message, 503, 'STORAGE_UNAVAILABLE');
      }
      return sendError(res, err?.message || 'Storage error', 503, 'STORAGE_UNAVAILABLE');
    }

    const storageBase = path.resolve(config.storagePath);
    const projectFilesDir = path.resolve(storageBase, finding.project_id, 'files');

    // Return existing open proposed fix if present
    const existingFix = fixesRepo.findProposedByFindingId(id);
    if (existingFix) {
      return sendSuccess(res, existingFix, 200);
    }

    // Generate fix via deterministic templates
    const result = generateFixForFinding(db, finding);
    if (!result.success || !result.fix) {
      return sendError(
        res,
        result.errorMessage || 'No automatic fix available for this finding',
        422,
        result.errorCode || 'NO_AUTOMATIC_FIX'
      );
    }

    const fixId = crypto.randomUUID();
    const newFix = fixesRepo.createFix({
      id: fixId,
      finding_id: finding.id,
      diff_text: result.fix.diffText,
      files_json: JSON.stringify(result.fix.files),
      status: 'proposed',
    });

    return sendSuccess(res, newFix, 201);
  }
);

// GET /api/findings/:id/fixes - List fixes of a finding
router.get(
  '/findings/:id/fixes',
  validate({ params: uuidParamSchema }),
  requireAccess('read', 'finding'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const fixesRepo = new FixesRepository(db);

    const finding = db.prepare('SELECT id FROM findings WHERE id = ?').get(id);
    if (!finding) {
      return sendError(res, 'Finding not found', 404);
    }

    const fixes = fixesRepo.findByFindingId(id);
    return sendSuccess(res, fixes);
  }
);

// GET /api/projects/:id/fixes - List fixes of a project with finding details
router.get(
  '/projects/:id/fixes',
  validate({ params: uuidParamSchema, query: listProjectFixesQuerySchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const { status, page, pageSize } = req.query as unknown as {
      status?: string;
      page: number;
      pageSize: number;
    };

    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const fixesRepo = new FixesRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const result = fixesRepo.findByProjectId(id, { status, page, pageSize });
    return sendSuccess(res, result);
  }
);

// POST /api/fixes/:id/approve - Approve a proposed fix and write .patch file
router.post(
  '/fixes/:id/approve',
  validate({ params: uuidParamSchema }),
  requireAccess('write', 'fix'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const fixesRepo = new FixesRepository(db);

    const fix = fixesRepo.findById(id);
    if (!fix) {
      return sendError(res, 'Fix not found', 404);
    }

    if (fix.status !== 'proposed') {
      return sendError(res, 'Fix has already been resolved', 409, 'FIX_ALREADY_RESOLVED');
    }

    // Write .patch file under backend/storage/<projectId>/patches/<fixId>.patch
    const storageBase = path.resolve(config.storagePath);
    const patchesDir = path.resolve(storageBase, fix.project_id, 'patches');
    if (!patchesDir.startsWith(storageBase + path.sep)) {
      return sendError(res, 'Unsafe storage path for patch directory', 500, 'STORAGE_ERROR');
    }

    fs.mkdirSync(patchesDir, { recursive: true });
    const patchFilePath = path.resolve(patchesDir, `${fix.id}.patch`);
    if (!patchFilePath.startsWith(patchesDir + path.sep)) {
      return sendError(res, 'Unsafe storage path for patch file', 500, 'STORAGE_ERROR');
    }

    // Write unified diff only
    fs.writeFileSync(patchFilePath, fix.diff_text, 'utf-8');

    const updatedFix = fixesRepo.approveFix(id);
    const patchRelPath = `patches/${fix.id}.patch`;

    return sendSuccess(res, {
      ...updatedFix,
      patch_path: patchRelPath,
    });
  }
);

// POST /api/fixes/:id/reject - Reject a proposed fix
router.post(
  '/fixes/:id/reject',
  validate({ params: uuidParamSchema }),
  requireAccess('write', 'fix'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const fixesRepo = new FixesRepository(db);

    const fix = fixesRepo.findById(id);
    if (!fix) {
      return sendError(res, 'Fix not found', 404);
    }

    if (fix.status !== 'proposed') {
      return sendError(res, 'Fix has already been resolved', 409, 'FIX_ALREADY_RESOLVED');
    }

    const updatedFix = fixesRepo.rejectFix(id, fix.finding_id);
    return sendSuccess(res, updatedFix);
  }
);

// POST /api/fixes/:id/apply - Apply fix changes to local files and persist via recordOverlay
router.post(
  '/fixes/:id/apply',
  validate({ params: uuidParamSchema }),
  requireAccess('write', 'fix'),
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const fixesRepo = new FixesRepository(db);

    const fix = fixesRepo.findById(id);
    if (!fix) {
      return sendError(res, 'Fix not found', 404);
    }

    try {
      const status = await ensureProjectFiles(fix.project_id);
      if (status === 'missing') {
        return sendError(
          res,
          'Project files are missing. Upload the ZIP again',
          409,
          'PROJECT_FILES_MISSING'
        );
      }
    } catch (err: any) {
      if (err instanceof ProjectRestoringError) {
        res.setHeader('Retry-After', err.retryAfter.toString());
        return sendError(res, err.message, 503, 'PROJECT_RESTORING');
      }
      if (err instanceof StorageUnavailableError) {
        return sendError(res, err.message, 503, 'STORAGE_UNAVAILABLE');
      }
      return sendError(res, err?.message || 'Storage error', 503, 'STORAGE_UNAVAILABLE');
    }

    const storageBase = path.resolve(config.storagePath);
    const projectFilesDir = path.resolve(storageBase, fix.project_id, 'files');

    const targets: Array<{ relPath: string; content?: string }> = [];
    if (req.body && req.body.filePath && req.body.content !== undefined) {
      targets.push({ relPath: req.body.filePath, content: req.body.content });
    } else if (fix.files && fix.files.length > 0) {
      for (const f of fix.files) {
        targets.push({ relPath: f, content: req.body?.content });
      }
    }

    if (targets.length === 0) {
      return sendError(res, 'No files associated with fix', 400);
    }

    for (const { relPath, content } of targets) {
      const targetPath = path.resolve(projectFilesDir, relPath);
      if (!targetPath.startsWith(projectFilesDir + path.sep) && targetPath !== projectFilesDir) {
        return sendError(res, 'Unsafe target file path', 400);
      }

      const existed = fs.existsSync(targetPath);
      const previousContent = existed ? fs.readFileSync(targetPath) : null;

      try {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        if (content !== undefined) {
          fs.writeFileSync(targetPath, content, 'utf-8');
        } else {
          const rawDiff = fix.diff_text || '';
          const addedLines = rawDiff
            .split('\n')
            .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
            .map((l) => l.slice(1));
          if (addedLines.length > 0) {
            const existingStr = previousContent ? previousContent.toString('utf-8') : '';
            const updated = existingStr ? `${existingStr.trimEnd()}\n${addedLines.join('\n')}\n` : `${addedLines.join('\n')}\n`;
            fs.writeFileSync(targetPath, updated, 'utf-8');
          }
        }

        // Call recordOverlay after writing local file
        await recordOverlay(fix.project_id, relPath, targetPath);
      } catch (storageErr: any) {
        // Rollback local change if recordOverlay fails
        if (existed && previousContent !== null) {
          fs.writeFileSync(targetPath, previousContent);
        } else if (!existed && fs.existsSync(targetPath)) {
          try {
            fs.unlinkSync(targetPath);
          } catch {}
        }

        if (storageErr instanceof StorageUnavailableError) {
          return sendError(res, storageErr.message, 503, 'STORAGE_UNAVAILABLE');
        }
        return sendError(res, storageErr?.message || 'Storage error', 503, 'STORAGE_UNAVAILABLE');
      }
    }

    const updatedFix = fixesRepo.applyFix(id);
    return sendSuccess(res, { ...updatedFix, applied: true });
  }
);

export default router;
