import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { extractZip, ZipError, type ExtractResult } from '../analysis/zip/index.js';
import { parseGithubUrl, downloadGithubZip, GithubError } from '../analysis/github/index.js';
import type { Project } from '../types.js';
import { scanProjectFiles } from '../analysis/scanner/index.js';
import { buildGraph } from '../analysis/graphBuilder/index.js';
import { runAllChecks } from '../checks/index.js';
import config from '../config.js';
import { getDatabase } from '../db/connection.js';
import { ProjectsRepository } from '../db/projectsRepository.js';
import { ScansRepository } from '../db/scansRepository.js';
import { GraphRepository } from '../db/graphRepository.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { validate } from '../utils/validation.js';
import {
  saveSource,
  ensureProjectFiles,
  deleteRemoteProject,
  getStorageStatus,
  StorageUnavailableError,
  ProjectRestoringError,
} from '../services/storage/index.js';
import { requireAccess } from '../services/auth/access.js';
import { requireVerifiedEmail } from '../services/email/verificationPolicy.js';
import { checkUserProjectQuota } from '../services/quotas/quotaService.js';
import { diffScans } from '../services/scanHistory/diffEngine.js';
import type { ScanFindingLedgerItem } from '../services/scanHistory/types.js';
import {
  buildModuleGraph,
  computeModuleImpact,
  explainImpact,
  type ProjectModuleItem,
} from '../services/impact/moduleImpact.js';
import { parseStackTrace } from '../services/errors/parseStackTrace.js';
import { mapErrorBlocksToProject, type FindingEntity } from '../services/errors/mapErrorToProject.js';
import { groupErrorBlocks, buildErrorExplanation } from '../services/errors/groupErrors.js';
import { DocsGenService, type DocKind, type DocLang } from '../services/docsgen/index.js';

const router = Router();

const requireLoginIfEnforced = (req: Request, res: Response, next: import('express').NextFunction) => {
  if (config.accountsEnforced && !req.user) {
    return sendError(res, 'Login required', 401, 'AUTH_REQUIRED');
  }
  next();
};

// Concurrency limiter for uploads: at most 2 concurrent uploads
let activeUploads = 0;
const MAX_CONCURRENT_UPLOADS = 2;

export function getActiveUploads(): number {
  return activeUploads;
}

export function setActiveUploads(count: number): void {
  activeUploads = count;
}

export function resetActiveUploads(): void {
  activeUploads = 0;
}

const projectIdParamsSchema = z.object({
  id: z.string().uuid({ message: 'Invalid project ID format, must be a UUID' }),
});

const filesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().optional(),
});

export interface ProcessProjectZipParams {
  tempZipPath: string;
  rawProjectName: string;
  extraScanNotes?: string | null;
  ownerId?: string | null;
}

export async function processProjectZip(
  params: ProcessProjectZipParams
): Promise<Project> {
  const { tempZipPath, rawProjectName, extraScanNotes } = params;
  const limits = config.upload;

  // Check first 2 bytes are ZIP signature 'PK' (0x50, 0x4B)
  try {
    const fd = fs.openSync(tempZipPath, 'r');
    const magic = Buffer.alloc(2);
    const bytesRead = fs.readSync(fd, magic, 0, 2, 0);
    fs.closeSync(fd);

    if (bytesRead < 2 || magic[0] !== 0x50 || magic[1] !== 0x4b) {
      throw new ZipError('ZIP_INVALID', 'Uploaded file is not a valid ZIP');
    }
  } catch (err: unknown) {
    if (err instanceof ZipError) throw err;
    throw new ZipError('ZIP_INVALID', 'Failed to inspect uploaded file');
  }

  // Set up project and extraction paths
  const projectId = crypto.randomUUID();
  const storageBase = path.resolve(config.storagePath);
  const tempStorageBase = path.resolve(config.tempStoragePath);
  const tempExtractionDir = path.resolve(tempStorageBase, `extract_${projectId}`);
  const projectDir = path.resolve(storageBase, projectId);
  const projectFilesDir = path.resolve(projectDir, 'files');

  // Explicitly ensure storage base and temp storage base exist
  fs.mkdirSync(storageBase, { recursive: true });
  fs.mkdirSync(tempStorageBase, { recursive: true });

  // Safety check: Ensure paths stay inside their respective base directories
  if (
    !tempExtractionDir.startsWith(tempStorageBase + path.sep) ||
    !projectDir.startsWith(storageBase + path.sep)
  ) {
    throw new ZipError('ZIP_UNSAFE_PATH', 'Invalid storage path');
  }

  // Extract ZIP
  let extractResult: ExtractResult;
  try {
    extractResult = await extractZip(tempZipPath, tempExtractionDir, limits);
  } catch (extractErr: unknown) {
    if (fs.existsSync(tempExtractionDir)) {
      fs.rmSync(tempExtractionDir, { recursive: true, force: true });
    }
    if (fs.existsSync(projectDir)) {
      fs.rmSync(projectDir, { recursive: true, force: true });
    }
    throw extractErr;
  }

  // Move extracted files to backend/storage/<projectId>/files/
  try {
    fs.mkdirSync(projectDir, { recursive: true });
    try {
      fs.renameSync(tempExtractionDir, projectFilesDir);
    } catch {
      // On Windows renameSync can occasionally fail with EPERM/EBUSY; fallback to copy + delete
      fs.cpSync(tempExtractionDir, projectFilesDir, { recursive: true });
      fs.rmSync(tempExtractionDir, { recursive: true, force: true });
    }
  } catch {
    if (fs.existsSync(tempExtractionDir)) {
      fs.rmSync(tempExtractionDir, { recursive: true, force: true });
    }
    if (fs.existsSync(projectDir)) {
      fs.rmSync(projectDir, { recursive: true, force: true });
    }
    throw new Error('STORAGE_ERROR');
  }

  // Sanitise project name from rawProjectName:
  // strip extension, allow letters, digits, space, dot, dash, underscore, max 80 chars, fallback "project"
  const nameWithoutExt = path.basename(rawProjectName, path.extname(rawProjectName));
  const sanitizedName = nameWithoutExt
    .replace(/[^a-zA-Z0-9 ._-]/g, '')
    .trim()
    .slice(0, 80)
    .trim();
  const projectName = sanitizedName || 'project';

  // Unique languages
  let languages = Array.from(new Set(extractResult.files.map((f) => f.language))).sort();
  if (!config.pythonAnalysis) {
    languages = languages.filter((l) => l !== 'Python');
  }
  const languagesJson = JSON.stringify(languages);

  // Skipped summary notes
  const skippedCategories: Record<string, number> = {};
  for (const item of extractResult.skipped) {
    const cat = item.reason.split(' ')[0] || item.reason;
    skippedCategories[cat] = (skippedCategories[cat] || 0) + 1;
  }
  let notes =
    extractResult.skippedCount > 0
      ? `Skipped ${extractResult.skippedCount} file(s): ` +
        Object.entries(skippedCategories)
          .map(([cat, count]) => `${cat} (${count})`)
          .join(', ')
      : null;

  const symlinksSkipped = extractResult.symlinksSkippedCount || 0;
  if (symlinksSkipped > 0) {
    const symlinkMsg = `${symlinksSkipped} symlinks skipped`;
    notes = notes ? `${notes} (${symlinkMsg})` : symlinkMsg;
  }

  if (extraScanNotes) {
    notes = notes ? `${notes}\n${extraScanNotes}` : extraScanNotes;
  }

  // Database save in single transaction
  const db = getDatabase();
  const repo = new ProjectsRepository(db);
  const scanId = crypto.randomUUID();
  const now = new Date().toISOString();

  let project: Project;
  try {
    project = repo.createWithScanAndFiles({
      project: {
        id: projectId,
        name: projectName,
        size_bytes: extractResult.totalBytes,
        file_count: extractResult.extractedCount,
        languages: languagesJson,
        created_at: now,
        last_scan_at: now,
        owner_id: params.ownerId ?? null,
      },
      scan: {
        id: scanId,
        started_at: now,
        finished_at: now,
        status: 'completed',
        files_total: extractResult.totalEntries,
        files_skipped: extractResult.skippedCount,
        notes,
      },
      files: extractResult.files.map((f) => ({
        id: crypto.randomUUID(),
        path: f.path,
        size: f.size,
        language: f.language,
        sensitive: f.sensitive,
      })),
    });
  } catch {
    // On DB failure, delete project folder and leave no partial data
    if (fs.existsSync(projectDir)) {
      fs.rmSync(projectDir, { recursive: true, force: true });
    }
    throw new Error('DB_ERROR');
  }

  // Save source archive to persistent remote storage (if S3 driver is active)
  try {
    const sourceToSave = fs.existsSync(projectFilesDir) ? projectFilesDir : tempZipPath;
    await saveSource(projectId, sourceToSave, extractResult.extractedCount);
  } catch (storageErr: any) {
    // If S3 upload fails, roll back the new project completely: DB rows + local folder
    try {
      repo.delete(projectId);
    } catch {}
    if (fs.existsSync(projectDir)) {
      fs.rmSync(projectDir, { recursive: true, force: true });
    }
    throw storageErr;
  }

  return {
    ...project,
    notes,
    ...(symlinksSkipped > 0 ? { symlinks_skipped: symlinksSkipped } : {}),
  } as Project;
}

// POST /api/projects - Upload ZIP and extract project
router.post('/projects', requireLoginIfEnforced, requireVerifiedEmail, async (req: Request, res: Response) => {
  if (config.accountsEnforced && !req.user) {
    return sendError(res, 'Login required', 401, 'AUTH_REQUIRED');
  }

  const quota = checkUserProjectQuota(getDatabase(), req.user);
  if (!quota.allowed) {
    res.setHeader('Retry-After', String(quota.retryAfterSeconds));
    return sendError(res, quota.error || 'Quota exceeded [QUOTA_EXCEEDED]', 429);
  }

  if (activeUploads >= MAX_CONCURRENT_UPLOADS) {
    if (!req.complete) {
      req.on('data', () => {});
      await new Promise<void>((resolve) => {
        req.on('end', () => resolve());
        req.on('error', () => resolve());
        req.resume();
      });
    }
    return sendError(res, 'Too many concurrent uploads', 429, 'TOO_MANY_UPLOADS');
  }

  activeUploads++;
  let tempFilePath: string | null = null;

  try {
    const limits = config.upload;

    // Ensure storage and temp storage directories exist before handling upload
    fs.mkdirSync(config.storagePath, { recursive: true });
    fs.mkdirSync(config.tempStoragePath, { recursive: true });

    const storage = multer.diskStorage({
      destination: (_req, _file, cb) => {
        fs.mkdirSync(config.tempStoragePath, { recursive: true });
        cb(null, config.tempStoragePath);
      },
      filename: (_req, _file, cb) => {
        cb(null, `${crypto.randomUUID()}.tmp`);
      },
    });

    const upload = multer({
      storage,
      limits: {
        fileSize: limits.maxZipSizeBytes,
        files: 1,
      },
    }).single('file');

    try {
      await new Promise<void>((resolve, reject) => {
        upload(req, res, (err: unknown) => {
          if (err) {
            return reject(err);
          }
          resolve();
        });
      });
    } catch (uploadErr: unknown) {
      if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
        return sendError(
          res,
          `File size exceeds limit (${limits.maxZipSizeBytes} bytes)`,
          413,
          'FILE_TOO_LARGE'
        );
      }
      return sendError(res, 'Invalid file upload', 400, 'UPLOAD_ERROR');
    }

    if (!req.file) {
      return sendError(res, 'No file uploaded, expected multipart field "file"', 400, 'MISSING_FILE');
    }

    tempFilePath = req.file.path;

    try {
      const project = await processProjectZip({
        tempZipPath: tempFilePath,
        rawProjectName: req.file.originalname || '',
        ownerId: config.accountsEnforced ? req.user?.id : null,
      });
      return sendSuccess(res, project, 201);
    } catch (err: unknown) {
      if (err instanceof StorageUnavailableError) {
        return sendError(res, err.message, 503, 'STORAGE_UNAVAILABLE');
      }
      if (err instanceof ZipError) {
        const statusCode = err.code === 'ZIP_INVALID' ? 400 : 422;
        return sendError(res, err.message, statusCode, err.code);
      }
      if (err instanceof Error && err.message === 'STORAGE_ERROR') {
        return sendError(res, 'Failed to move extracted files to storage', 500, 'STORAGE_ERROR');
      }
      if (err instanceof Error && err.message === 'DB_ERROR') {
        return sendError(res, 'Failed to save project records to database', 500, 'DB_ERROR');
      }
      return sendError(res, 'Failed to extract ZIP archive', 400, 'ZIP_INVALID');
    }
  } finally {
    activeUploads--;
    const fileToUnlink = tempFilePath || (req as any).file?.path;
    if (fileToUnlink && fs.existsSync(fileToUnlink)) {
      try {
        fs.unlinkSync(fileToUnlink);
      } catch {
        // ignore unlink errors
      }
    }
  }
});

const importGithubBodySchema = z.object({
  url: z.string({ required_error: 'URL is required', invalid_type_error: 'URL must be a string' }),
});

// POST /api/projects/import-github - Download public GitHub repository ZIP and extract project
router.post(
  '/projects/import-github',
  requireLoginIfEnforced,
  requireVerifiedEmail,
  validate({ body: importGithubBodySchema }),
  async (req: Request, res: Response) => {
    if (config.accountsEnforced && !req.user) {
      return sendError(res, 'Login required', 401, 'AUTH_REQUIRED');
    }

    const quota = checkUserProjectQuota(getDatabase(), req.user);
    if (!quota.allowed) {
      res.setHeader('Retry-After', String(quota.retryAfterSeconds));
      return sendError(res, quota.error || 'Quota exceeded [QUOTA_EXCEEDED]', 429);
    }

    if (activeUploads >= MAX_CONCURRENT_UPLOADS) {
      return sendError(res, 'Too many concurrent uploads', 429, 'TOO_MANY_UPLOADS');
    }

    activeUploads++;
    let tempZipPath: string | null = null;

    try {
      // 1. Parse and validate GitHub URL (pure check, no network request on invalid)
      const parsed = parseGithubUrl(req.body.url);

      // 2. Prepare isolated temporary storage path
      fs.mkdirSync(config.tempStoragePath, { recursive: true });
      tempZipPath = path.resolve(config.tempStoragePath, `${crypto.randomUUID()}.tmp`);

      // 3. Download repository ZIP from GitHub
      await downloadGithubZip(parsed, tempZipPath);

      // 4. Process ZIP through the shared pipeline
      const extraScanNotes = `Imported from github.com/${parsed.owner}/${parsed.repo} (public)`;
      const project = await processProjectZip({
        tempZipPath,
        rawProjectName: parsed.repo,
        extraScanNotes,
        ownerId: config.accountsEnforced ? req.user?.id : null,
      });

      return sendSuccess(res, project, 201);
    } catch (err: unknown) {
      if (err instanceof StorageUnavailableError) {
        return sendError(res, err.message, 503, 'STORAGE_UNAVAILABLE');
      }
      if (err instanceof GithubError) {
        switch (err.code) {
          case 'GITHUB_URL_INVALID':
            return sendError(res, 'Invalid GitHub repository link', 400, err.code);
          case 'GITHUB_REPO_NOT_FOUND':
            return sendError(res, err.message, 404, err.code);
          case 'GITHUB_REPO_TOO_LARGE':
            return sendError(res, 'Repository exceeds maximum size limit', 413, err.code);
          case 'GITHUB_UNAVAILABLE':
            return sendError(res, 'GitHub service is unavailable or rate limited', 502, err.code);
          case 'GITHUB_UNREACHABLE':
            return sendError(res, 'Unable to reach GitHub', 502, err.code);
          case 'GITHUB_REDIRECT_BLOCKED':
            return sendError(res, 'Download redirect was blocked', 502, err.code);
        }
      }

      if (err instanceof ZipError) {
        const statusCode = err.code === 'ZIP_INVALID' ? 400 : 422;
        return sendError(res, err.message, statusCode, err.code);
      }

      if (err instanceof Error && err.message === 'STORAGE_ERROR') {
        return sendError(res, 'Failed to store project files', 500, 'STORAGE_ERROR');
      }

      if (err instanceof Error && err.message === 'DB_ERROR') {
        return sendError(res, 'Failed to save project records to database', 500, 'DB_ERROR');
      }

      return sendError(res, 'Failed to import repository', 500, 'IMPORT_ERROR');
    } finally {
      activeUploads--;
      if (tempZipPath && fs.existsSync(tempZipPath)) {
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            fs.unlinkSync(tempZipPath);
            break;
          } catch (e: any) {
            if (attempt < 4 && (e.code === 'EBUSY' || e.code === 'EPERM')) {
              const start = Date.now();
              while (Date.now() - start < 20) {}
            }
          }
        }
      }
    }
  }
);

// GET /api/projects - list projects, newest first
router.get('/projects', (req: Request, res: Response) => {
  if (config.accountsEnforced) {
    if (!req.user) {
      return sendError(res, 'Login required', 401, 'AUTH_REQUIRED');
    }
    const db = getDatabase();
    const repo = new ProjectsRepository(db);
    const projects = repo.findAllForUser(req.user);
    return sendSuccess(res, projects);
  }
  const db = getDatabase();
  const repo = new ProjectsRepository(db);
  const projects = repo.findAll();
  return sendSuccess(res, projects);
});

// GET /api/projects/:id - get single project
router.get(
  '/projects/:id',
  validate({ params: projectIdParamsSchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const repo = new ProjectsRepository(db);
    const project = repo.findById(id);

    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    return sendSuccess(res, project);
  }
);

// GET /api/projects/:id/files - list project files with pagination and search
router.get(
  '/projects/:id/files',
  validate({ params: projectIdParamsSchema, query: filesQuerySchema }),
  requireAccess('read', 'project'),
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { page, pageSize, q } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
    };

    const db = getDatabase();
    const repo = new ProjectsRepository(db);

    const project = repo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    // Ensure project files are present (hydrating from remote storage if needed)
    try {
      const status = await ensureProjectFiles(id);
      if (status === 'missing') {
        return sendError(
          res,
          'Project files are missing. Upload the ZIP again',
          409,
          'PROJECT_FILES_MISSING'
        );
      }
    } catch (storageErr: any) {
      if (storageErr instanceof ProjectRestoringError) {
        res.setHeader('Retry-After', storageErr.retryAfter.toString());
        return sendError(res, storageErr.message, 503, 'PROJECT_RESTORING');
      }
      if (storageErr instanceof StorageUnavailableError) {
        return sendError(res, storageErr.message, 503, 'STORAGE_UNAVAILABLE');
      }
      return sendError(res, storageErr?.message || 'Storage error', 503, 'STORAGE_UNAVAILABLE');
    }

    const storageBase = path.resolve(config.storagePath);
    const projectFilesDir = path.resolve(storageBase, id, 'files');

    const filesResult = repo.findFiles(id, { page, pageSize, q });
    return sendSuccess(res, filesResult);
  }
);

// GET /api/projects/:id/tests - list project test runs
router.get(
  '/projects/:id/tests',
  validate({ params: projectIdParamsSchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const repo = new ProjectsRepository(db);

    const project = repo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const testRuns = repo.getTestRuns(id);
    return sendSuccess(res, testRuns);
  }
);

// DELETE /api/projects/:id - delete project and its storage
router.delete(
  '/projects/:id',
  validate({ params: projectIdParamsSchema }),
  requireAccess('delete', 'project'),
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const repo = new ProjectsRepository(db);

    const project = repo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    // 1. Delete from database (foreign key cascade removes scans, project_files, nodes, etc.)
    repo.delete(id);

    // 2. Safely clean up storage folder under backend/storage/<id> if it exists
    const storageBase = path.resolve(config.storagePath);
    const projectStorageDir = path.resolve(storageBase, id);

    // Guard: Ensure directory is strictly within storageBase to prevent path traversal
    if (projectStorageDir.startsWith(storageBase + path.sep)) {
      if (fs.existsSync(projectStorageDir)) {
        fs.rmSync(projectStorageDir, { recursive: true, force: true });
      }
    }

    // 3. Delete remote objects if remote storage is used
    let warning: string | undefined = undefined;
    try {
      await deleteRemoteProject(id);
    } catch (err: any) {
      console.warn(`[storage] Warning: failed to delete remote objects for project ${id}:`, err?.message);
      warning = err?.message || 'Failed to remove remote objects';
    }

    const payload: { id: string; deleted: boolean; warning?: string } = { id, deleted: true };
    if (warning) {
      payload.warning = warning;
    }
    return sendSuccess(res, payload);
  }
);

// POST /api/projects/:id/scan - Scan project files and build dependency graph
router.post(
  '/projects/:id/scan',
  validate({ params: projectIdParamsSchema }),
  requireAccess('write', 'project'),
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const scansRepo = new ScansRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    // Ensure project files are present (hydrating from remote storage if needed)
    try {
      const status = await ensureProjectFiles(id);
      if (status === 'missing') {
        return sendError(
          res,
          'Project files are missing. Upload the ZIP again',
          409,
          'PROJECT_FILES_MISSING'
        );
      }
    } catch (storageErr: any) {
      if (storageErr instanceof ProjectRestoringError) {
        res.setHeader('Retry-After', storageErr.retryAfter.toString());
        return sendError(res, storageErr.message, 503, 'PROJECT_RESTORING');
      }
      if (storageErr instanceof StorageUnavailableError) {
        return sendError(res, storageErr.message, 503, 'STORAGE_UNAVAILABLE');
      }
      return sendError(res, storageErr?.message || 'Storage error', 503, 'STORAGE_UNAVAILABLE');
    }

    const storageBase = path.resolve(config.storagePath);
    const projectFilesDir = path.resolve(storageBase, id, 'files');

    const scanId = crypto.randomUUID();
    const startedAt = new Date().toISOString();

    // 1. Create running scan record
    scansRepo.create({
      id: scanId,
      project_id: id,
      started_at: startedAt,
      status: 'running',
    });

    try {

      // 2. Scan project files safely
      const scannedFiles = scanProjectFiles(projectFilesDir, {
        maxSingleFileSizeBytes: config.upload.maxSingleFileSizeBytes,
      });

      // 3. Build graph
      const graphResult = buildGraph(scannedFiles, {
        projectId: id,
        scanId,
        projectName: project.name,
      });

      // 4. Run static analysis checks
      const checksResult = runAllChecks({
        projectId: id,
        scanId,
        nodes: graphResult.nodes,
        edges: graphResult.edges,
        files: scannedFiles,
      });

      const combinedNotes = `${graphResult.notes} ${checksResult.notesSummary}`.trim();
      const finishedAt = new Date().toISOString();

      // 5. Save graph and findings inside single transaction
      const completedScan = scansRepo.saveGraphTransaction(
        id,
        scanId,
        graphResult.nodes,
        graphResult.edges,
        {
          finished_at: finishedAt,
          status: 'completed',
          files_total: graphResult.filesTotal,
          files_skipped: graphResult.filesSkipped,
          notes: combinedNotes,
        },
        checksResult.findings
      );

      return sendSuccess(res, completedScan);
    } catch {
      const finishedAt = new Date().toISOString();

      scansRepo.update(scanId, {
        finished_at: finishedAt,
        status: 'failed',
        files_total: 0,
        files_skipped: 0,
        notes: 'Scan failed due to an internal processing error',
      });

      return sendError(res, 'Scan failed', 500, 'SCAN_FAILED');
    }
  }
);

// GET /api/projects/:id/export - Export project files as ZIP
router.get(
  '/projects/:id/export',
  validate({ params: projectIdParamsSchema }),
  requireAccess('read', 'project'),
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    try {
      const status = await ensureProjectFiles(id);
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
    const projectFilesDir = path.resolve(storageBase, id, 'files');

    const yazl = await import('yazl');
    const zipfile = new yazl.ZipFile();

    function addDir(dir: string, base: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(base, full).replace(/\\/g, '/');
        if (entry.isDirectory()) {
          addDir(full, base);
        } else if (entry.isFile()) {
          zipfile.addFile(full, rel);
        }
      }
    }
    addDir(projectFilesDir, projectFilesDir);
    zipfile.end();

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${project.name}.zip"`);
    zipfile.outputStream.pipe(res);
  }
);

// GET /api/projects/:id/scans - List scans for a project, newest first
router.get(
  '/projects/:id/scans',
  validate({ params: projectIdParamsSchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const scansRepo = new ScansRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const scans = scansRepo.findByProjectId(id);

    // Fetch finding counts for each scan from scan_findings
    const scanFindingRows = db
      .prepare(`
        SELECT scan_id, status_in_scan, severity, COUNT(*) as cnt
        FROM scan_findings
        WHERE project_id = ?
        GROUP BY scan_id, status_in_scan, severity
      `)
      .all(id) as Array<{ scan_id: string; status_in_scan: string; severity: string; cnt: number }>;

    const countsByScanId = new Map<
      string,
      {
        total: number;
        bySeverity: { critical: number; high: number; medium: number; low: number };
        new: number;
        stillOpen: number;
        fixed: number;
        regressed: number;
      }
    >();

    for (const row of scanFindingRows) {
      let entry = countsByScanId.get(row.scan_id);
      if (!entry) {
        entry = {
          total: 0,
          bySeverity: { critical: 0, high: 0, medium: 0, low: 0 },
          new: 0,
          stillOpen: 0,
          fixed: 0,
          regressed: 0,
        };
        countsByScanId.set(row.scan_id, entry);
      }
      const sev = row.severity?.toLowerCase();
      if (row.status_in_scan === 'new') {
        entry.new += row.cnt;
        entry.total += row.cnt;
        if (sev in entry.bySeverity) entry.bySeverity[sev as keyof typeof entry.bySeverity] += row.cnt;
      } else if (row.status_in_scan === 'still_open') {
        entry.stillOpen += row.cnt;
        entry.total += row.cnt;
        if (sev in entry.bySeverity) entry.bySeverity[sev as keyof typeof entry.bySeverity] += row.cnt;
      } else if (row.status_in_scan === 'regressed') {
        entry.regressed += row.cnt;
        entry.total += row.cnt;
        if (sev in entry.bySeverity) entry.bySeverity[sev as keyof typeof entry.bySeverity] += row.cnt;
      } else if (row.status_in_scan === 'fixed') {
        entry.fixed += row.cnt;
      }
    }

    const enrichedScans = scans.map((s) => ({
      ...s,
      counts: countsByScanId.get(s.id) ?? null,
    }));

    return sendSuccess(res, enrichedScans);
  }
);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/projects/:id/scans/diff?from=<scanId>&to=<scanId>
router.get(
  '/projects/:id/scans/diff',
  validate({ params: projectIdParamsSchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const { from, to } = req.query;

    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const scansRepo = new ScansRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    if (from !== undefined && (typeof from !== 'string' || !UUID_PATTERN.test(from))) {
      return sendError(res, 'Invalid scan id', 400, 'VALIDATION_ERROR');
    }
    if (to !== undefined && (typeof to !== 'string' || !UUID_PATTERN.test(to))) {
      return sendError(res, 'Invalid scan id', 400, 'VALIDATION_ERROR');
    }

    let toScan: import('../types.js').Scan | undefined;
    if (to) {
      toScan = scansRepo.findById(to as string);
      if (!toScan || toScan.project_id !== id) {
        return sendError(res, 'Scan not found', 404, 'SCAN_NOT_FOUND');
      }
    } else {
      const latest = db
        .prepare(`
          SELECT * FROM scans
          WHERE project_id = ? AND status = 'completed'
          ORDER BY finished_at DESC, started_at DESC, id DESC
          LIMIT 1
        `)
        .get(id) as import('../types.js').Scan | undefined;
      if (!latest) {
        return sendError(res, 'Scan this project first', 409, 'SCAN_REQUIRED');
      }
      toScan = latest;
    }

    let fromScan: import('../types.js').Scan | null = null;

    if (from) {
      const found = scansRepo.findById(from as string);
      if (!found || found.project_id !== id) {
        return sendError(res, 'Scan not found', 404, 'SCAN_NOT_FOUND');
      }
      fromScan = found;
    } else {
      // Find completed scan immediately preceding toScan
      const prev = db
        .prepare(`
          SELECT * FROM scans
          WHERE project_id = ? AND status = 'completed'
            AND (
              finished_at < ? OR
              (finished_at = ? AND started_at < ?) OR
              (finished_at = ? AND started_at = ? AND id < ?)
            )
          ORDER BY finished_at DESC, started_at DESC, id DESC
          LIMIT 1
        `)
        .get(
          id,
          toScan.finished_at,
          toScan.finished_at,
          toScan.started_at,
          toScan.finished_at,
          toScan.started_at,
          toScan.id
        ) as import('../types.js').Scan | undefined;

      fromScan = prev ?? null;
    }

    // Ledger for current scan (toScan)
    const currentLedger = db
      .prepare('SELECT * FROM scan_findings WHERE scan_id = ?')
      .all(toScan.id) as ScanFindingLedgerItem[];

    // Ledger for previous scan (fromScan)
    let previousLedger: ScanFindingLedgerItem[] | null = null;
    if (fromScan) {
      previousLedger = db
        .prepare('SELECT * FROM scan_findings WHERE scan_id = ?')
        .all(fromScan.id) as ScanFindingLedgerItem[];
    }

    // Previously fixed fingerprints in scans strictly before toScan
    const fixedRows = db
      .prepare(`
        SELECT DISTINCT sf.fingerprint
        FROM scan_findings sf
        JOIN scans s ON sf.scan_id = s.id
        WHERE sf.project_id = ? AND sf.status_in_scan = 'fixed'
          AND (
            s.finished_at < ? OR
            (s.finished_at = ? AND s.started_at < ?) OR
            (s.finished_at = ? AND s.started_at = ? AND s.id < ?)
          )
      `)
      .all(
        id,
        toScan.finished_at,
        toScan.finished_at,
        toScan.started_at,
        toScan.finished_at,
        toScan.started_at,
        toScan.id
      ) as Array<{ fingerprint: string }>;
    const previouslyFixedFingerprints = fixedRows.map((r) => r.fingerprint);

    // Applied fix fingerprints for resolution type
    const appliedArchiveRows = db
      .prepare('SELECT DISTINCT fingerprint FROM fixes_archive WHERE project_id = ? AND applied_at IS NOT NULL')
      .all(id) as Array<{ fingerprint: string }>;
    const appliedActiveRows = db
      .prepare(`
        SELECT DISTINCT sf.fingerprint
        FROM fixes f
        JOIN scan_findings sf ON f.finding_id = sf.finding_id
        WHERE sf.project_id = ? AND f.applied_at IS NOT NULL
      `)
      .all(id) as Array<{ fingerprint: string }>;
    const appliedFixFingerprints = new Set([
      ...appliedArchiveRows.map((r) => r.fingerprint),
      ...appliedActiveRows.map((r) => r.fingerprint),
    ]);

    const diffResult = diffScans(
      previousLedger,
      currentLedger,
      { previouslyFixedFingerprints },
      { appliedFixFingerprints }
    );

    return sendSuccess(res, {
      ...diffResult,
      fromScanId: fromScan ? fromScan.id : null,
      toScanId: toScan.id,
      baseline: diffResult.baseline,
    });
  }
);

const graphQuerySchema = z
  .object({
    level: z.coerce.number().int().min(1).max(3).default(1),
    focus: z.string().uuid({ message: 'Invalid focus ID format, must be a UUID' }).optional(),
    depth: z.coerce.number().int().min(1).max(3).default(1),
    maxNodes: z.coerce.number().int().min(1).max(500).default(200),
  })
  .refine(
    (data) => {
      if ((data.level === 2 || data.level === 3) && !data.focus) {
        return false;
      }
      return true;
    },
    {
      message: 'focus parameter is required for level 2 and level 3',
      path: ['focus'],
    }
  );

const graphSearchQuerySchema = z.object({
  q: z.string().optional(),
  type: z.enum(['project', 'module', 'frontend', 'backend', 'api', 'database', 'config', 'test']).optional(),
  severity: z.enum(['critical', 'high', 'medium', 'low', 'unknown']).optional(),
  verification: z.enum(['not_tested', 'reproduced', 'fix_proposed', 'fix_verified']).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

const nodeDetailsParamsSchema = z.object({
  id: z.string().uuid({ message: 'Invalid project ID format, must be a UUID' }),
  nodeId: z.string().uuid({ message: 'Invalid node ID format, must be a UUID' }),
});

const impactQuerySchema = z.object({
  node: z.string().uuid({ message: 'Invalid node ID format, must be a UUID' }),
  depth: z.coerce.number().int().min(1).max(10).default(10),
  maxNodes: z.coerce.number().int().min(1).max(500).default(300),
  lang: z.enum(['en', 'hi']).default('en'),
});

const moduleImpactQuerySchema = z.object({
  moduleId: z.string().uuid({ message: 'Invalid module ID format, must be a UUID' }),
  depth: z.coerce.number().int().min(1).max(20).default(10),
  lang: z.enum(['en', 'hi']).default('en'),
});

// GET /api/projects/:id/graph/search - Search nodes with filters
router.get(
  '/projects/:id/graph/search',
  validate({ params: projectIdParamsSchema, query: graphSearchQuerySchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const { q, type, severity, verification, limit, offset } = req.query as any;

    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const graphRepo = new GraphRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const result = graphRepo.search(id, {
      q,
      type,
      severity,
      verification,
      limit,
      offset,
    });

    return sendSuccess(res, result);
  }
);

// GET /api/projects/:id/graph/nodes/:nodeId - Detailed node view with connections
router.get(
  '/projects/:id/graph/nodes/:nodeId',
  validate({ params: nodeDetailsParamsSchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id, nodeId } = req.params;

    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const graphRepo = new GraphRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const result = graphRepo.getNodeDetails(id, nodeId);
    if (!result) {
      return sendError(res, 'Node not found', 404);
    }

    return sendSuccess(res, result);
  }
);

// GET /api/projects/:id/graph - Level 1, Level 2, or Level 3 graph view
router.get(
  '/projects/:id/graph',
  validate({ params: projectIdParamsSchema, query: graphQuerySchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const { level, focus, depth, maxNodes } = req.query as any;

    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const graphRepo = new GraphRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    let result = null;
    if (level === 1) {
      result = graphRepo.getLevel1(id, maxNodes);
    } else if (level === 2) {
      result = graphRepo.getLevel2(id, focus, maxNodes);
    } else if (level === 3) {
      result = graphRepo.getLevel3(id, focus, depth, maxNodes);
    }

    if (!result) {
      return sendError(res, 'Graph node not found in project', 404);
    }

    return sendSuccess(res, result);
  }
);

// GET /api/projects/:id/impact - Change impact analysis for a node
router.get(
  '/projects/:id/impact',
  validate({ params: projectIdParamsSchema, query: impactQuerySchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const { node, depth, maxNodes, lang } = req.query as unknown as {
      node: string;
      depth: number;
      maxNodes: number;
      lang?: 'en' | 'hi';
    };

    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const graphRepo = new GraphRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    // Check if project has undergone a real analysis scan (SAME never-scanned rule as reports route)
    const { nodeCount } = db
      .prepare('SELECT COUNT(*) as nodeCount FROM nodes WHERE project_id = ?')
      .get(id) as { nodeCount: number };

    if (nodeCount === 0) {
      return sendError(res, 'Scan the project first [SCAN_REQUIRED]', 409, 'SCAN_REQUIRED');
    }

    // Check node exists globally and in this project
    const rawNode = db
      .prepare('SELECT id, project_id, type FROM nodes WHERE id = ?')
      .get(node) as { id: string; project_id: string; type: string } | undefined;

    if (!rawNode || rawNode.project_id !== id) {
      return sendError(res, 'Node not found', 404);
    }

    // Module nodes are not supported as start node in Phase 2 feature A
    if (rawNode.type === 'module' || rawNode.type === 'project') {
      return sendError(
        res,
        'Choose a file, API or config node [IMPACT_NODE_UNSUPPORTED]',
        400,
        'IMPACT_NODE_UNSUPPORTED'
      );
    }

    const result = graphRepo.getImpact(id, node, { depth, maxNodes });
    if (!result) {
      return sendError(res, 'Node not found', 404);
    }

    const explanation = explainImpact({ kind: 'file', result, lang: lang || 'en' });
    return sendSuccess(res, { ...result, explanation });
  }
);

// GET /api/projects/:id/modules - List project modules with file counts and direct dependencies
router.get(
  '/projects/:id/modules',
  validate({ params: projectIdParamsSchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const { nodeCount } = db
      .prepare('SELECT COUNT(*) as nodeCount FROM nodes WHERE project_id = ?')
      .get(id) as { nodeCount: number };

    if (nodeCount === 0) {
      return sendError(res, 'Scan the project first [SCAN_REQUIRED]', 409, 'SCAN_REQUIRED');
    }

    const { projectFilesCount } = db
      .prepare('SELECT COUNT(*) as projectFilesCount FROM project_files WHERE project_id = ?')
      .get(id) as { projectFilesCount: number };

    const nodes = db.prepare('SELECT * FROM nodes WHERE project_id = ?').all(id) as any[];
    const edges = db.prepare('SELECT * FROM edges WHERE project_id = ?').all(id) as any[];

    const moduleGraph = buildModuleGraph(nodes, edges);
    const modulesList: ProjectModuleItem[] = [];

    let totalAssignedFiles = 0;
    for (const mod of moduleGraph.modules.values()) {
      const rev = moduleGraph.reverseAdjacency.get(mod.id) || [];
      const fwd = moduleGraph.forwardAdjacency.get(mod.id) || [];
      const directDependentsCount = rev.filter((t) => t.status === 'resolved').length;
      const directDependenciesCount = fwd.filter((t) => t.status === 'resolved').length;

      totalAssignedFiles += mod.fileCount;
      modulesList.push({
        id: mod.id,
        label: mod.label,
        fileCount: mod.fileCount,
        otherNodeCount: mod.otherNodeCount,
        directDependentsCount,
        directDependenciesCount,
      });
    }

    modulesList.sort((a, b) => a.label.localeCompare(b.label));

    // Calculate unassigned files from project_files not belonging to any module
    const assignedPaths = new Set<string>();
    for (const node of nodes) {
      if (node.parent_id && moduleGraph.modules.has(node.parent_id) && node.path) {
        const isApi = node.type === 'api' || node.type === 'endpoint';
        const isEnvVar = node.type === 'env' || node.label?.startsWith('env:') || (node.type === 'config' && !node.path?.includes('.'));
        if (!isApi && !isEnvVar) {
          const norm = node.path.replace(/\\/g, '/');
          const cleanPath = project.name && norm.startsWith(project.name + '/') ? norm.slice(project.name.length + 1) : norm;
          assignedPaths.add(cleanPath);
        }
      }
    }
    const allProjectFiles = db.prepare('SELECT path FROM project_files WHERE project_id = ?').all(id) as { path: string }[];
    let unassignedFiles = 0;
    for (const pf of allProjectFiles) {
      const normPf = pf.path.replace(/\\/g, '/');
      if (!assignedPaths.has(normPf)) {
        unassignedFiles++;
      }
    }

    return res.status(200).json({
      data: modulesList,
      unassignedFiles,
      unassigned_files: unassignedFiles,
      error: null,
    });
  }
);

// GET /api/projects/:id/impact/module?moduleId=<id>&lang=en|hi - Module-level impact analysis
router.get(
  '/projects/:id/impact/module',
  validate({ params: projectIdParamsSchema, query: moduleImpactQuerySchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const { moduleId, depth, lang } = req.query as unknown as {
      moduleId: string;
      depth: number;
      lang?: 'en' | 'hi';
    };

    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);

    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const { nodeCount } = db
      .prepare('SELECT COUNT(*) as nodeCount FROM nodes WHERE project_id = ?')
      .get(id) as { nodeCount: number };

    if (nodeCount === 0) {
      return sendError(res, 'Scan the project first [SCAN_REQUIRED]', 409, 'SCAN_REQUIRED');
    }

    const rawNode = db
      .prepare('SELECT id, project_id, type FROM nodes WHERE id = ?')
      .get(moduleId) as { id: string; project_id: string; type: string } | undefined;

    if (!rawNode || rawNode.project_id !== id) {
      return sendError(res, 'Module not found [MODULE_NOT_FOUND]', 404, 'MODULE_NOT_FOUND');
    }

    if (rawNode.type !== 'module') {
      return sendError(
        res,
        'Choose a module node [IMPACT_NODE_UNSUPPORTED]',
        400,
        'IMPACT_NODE_UNSUPPORTED'
      );
    }

    const nodes = db.prepare('SELECT * FROM nodes WHERE project_id = ?').all(id) as any[];
    const edges = db.prepare('SELECT * FROM edges WHERE project_id = ?').all(id) as any[];

    const moduleGraph = buildModuleGraph(nodes, edges);
    const impactResult = computeModuleImpact(moduleGraph, moduleId, { depth });
    const explanation = explainImpact({ kind: 'module', result: impactResult, lang: lang || 'en' });

    return sendSuccess(res, {
      ...impactResult,
      explanation,
    });
  }
);

const errorAnalyzeBodySchema = z.object({
  text: z.string().min(1, 'Error text is required').max(20000, 'Error text must not exceed 20,000 characters'),
  lang: z.enum(['en', 'hi']).optional(),
});

const errorAnalyzeIpAttempts = new Map<string, number[]>();
function checkErrorAnalyzeRateLimit(ip: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxAttempts = 60;
  const timestamps = (errorAnalyzeIpAttempts.get(ip) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxAttempts) {
    const oldest = timestamps[0];
    const retryAfter = Math.ceil((oldest + windowMs - now) / 1000);
    return { allowed: false, retryAfter: Math.max(1, retryAfter) };
  }
  timestamps.push(now);
  errorAnalyzeIpAttempts.set(ip, timestamps);
  return { allowed: true, retryAfter: 0 };
}

// POST /api/projects/:id/errors/analyze - Error-to-code trace analysis
router.post(
  '/projects/:id/errors/analyze',
  validate({ params: projectIdParamsSchema, body: errorAnalyzeBodySchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateLimit = checkErrorAnalyzeRateLimit(clientIp);
    if (!rateLimit.allowed) {
      res.setHeader('Retry-After', String(rateLimit.retryAfter));
      return sendError(res, 'Rate limit exceeded for error analysis. Try again later.', 429, 'RATE_LIMITED');
    }

    const { id } = req.params;
    const { text, lang } = req.body as { text: string; lang?: 'en' | 'hi' };

    const db = getDatabase();
    const projectsRepo = new ProjectsRepository(db);
    const project = projectsRepo.findById(id);
    if (!project) {
      return sendError(res, 'Project not found', 404);
    }

    const { nodeCount } = db
      .prepare('SELECT COUNT(*) as nodeCount FROM nodes WHERE project_id = ?')
      .get(id) as { nodeCount: number };
    if (!nodeCount) {
      return sendError(res, 'Scan the project first [SCAN_REQUIRED]', 409, 'SCAN_REQUIRED');
    }

    // 1. Parse stack trace (pure, offline)
    const parseResult = parseStackTrace(text);

    // 2. Fetch project context from DB
    const projectFiles = (db
      .prepare('SELECT path FROM project_files WHERE project_id = ?')
      .all(id) as Array<{ path: string }>).map((f) => f.path);

    const nodes = db.prepare('SELECT id, type, label, path FROM nodes WHERE project_id = ?').all(id) as any[];
    const edges = db.prepare('SELECT id, source_id, target_id, relation, status FROM edges WHERE project_id = ?').all(id) as any[];
    const findingRows = db
      .prepare('SELECT id, rule_id, severity, title, evidence_json FROM findings WHERE project_id = ?')
      .all(id) as Array<{ id: string; rule_id: string; severity: string; title: string; evidence_json: string | null }>;

    const findings: FindingEntity[] = findingRows.map((f) => {
      let filePath = '';
      let fileLine: number | null = null;
      if (f.evidence_json) {
        try {
          const parsed = JSON.parse(f.evidence_json);
          const first = Array.isArray(parsed) ? parsed[0] : parsed;
          if (first) {
            filePath = first.file || first.path || '';
            fileLine = typeof first.line === 'number' ? first.line : null;
          }
        } catch {}
      }
      return {
        id: f.id,
        rule_id: f.rule_id,
        severity: f.severity,
        title: f.title,
        path: filePath,
        line: fileLine,
      };
    });

    // 3. Map error blocks to project files & correlate findings
    const analyzedBlocks = mapErrorBlocksToProject(parseResult.blocks, projectFiles, nodes, edges, findings);

    // 4. Group errors by signature & shared root dependencies
    const groups = groupErrorBlocks(analyzedBlocks, nodes, edges);

    // 5. Generate deterministic English/Hinglish explanation
    const explanation = buildErrorExplanation(analyzedBlocks, groups, lang || 'en');

    const mappedCount = analyzedBlocks.filter((b) => b.origin?.status === 'Detected' || b.origin?.status === 'Likely').length;
    const summary = {
      blocks: analyzedBlocks.length,
      mapped: mappedCount,
      unknown: analyzedBlocks.length - mappedCount,
      groups: groups.length,
    };

    return sendSuccess(res, {
      blocks: analyzedBlocks,
      groups,
      summary,
      explanation,
      truncated: parseResult.truncated,
    });
  }
);

const docsParamsSchema = z.object({
  id: z.string().min(1, 'Project ID is required'),
});

const docsQuerySchema = z.object({
  kind: z.enum(['readme', 'api', 'env']).optional().default('readme'),
  lang: z.enum(['en', 'hi']).optional().default('en'),
});

// GET /api/projects/:id/docs - Automated draft documentation (readme, api, env)
router.get(
  '/projects/:id/docs',
  validate({ params: docsParamsSchema, query: docsQuerySchema }),
  requireAccess('read', 'project'),
  (req: Request, res: Response) => {
    const { id } = req.params;
    const kind = (req.query.kind as DocKind) || 'readme';
    const lang = (req.query.lang as DocLang) || 'en';

    try {
      const db = getDatabase();
      const docsService = new DocsGenService(db);
      const result = docsService.getProjectDocs(id, kind, lang);
      return sendSuccess(res, result);
    } catch (err: any) {
      if (err.code === 'PROJECT_NOT_FOUND') {
        return sendError(res, err.message, 404, 'PROJECT_NOT_FOUND');
      }
      if (err.code === 'SCAN_REQUIRED') {
        return sendError(res, err.message, 409, 'SCAN_REQUIRED');
      }
      if (err.code === 'DOCS_GEN_DISABLED') {
        return sendError(res, err.message, 404, 'DOCS_GEN_DISABLED');
      }
      return sendError(res, 'Failed to generate documentation', 500);
    }
  }
);

// GET /api/admin/storage/status - storage status route (minimal, leak-free)
router.get('/admin/storage/status', async (req: Request, res: Response) => {
  if (config.accountsEnforced) {
    if (!req.user) {
      return sendError(res, 'Login required', 401, 'AUTH_REQUIRED');
    }
    if (req.user.role !== 'admin') {
      return sendError(res, 'Forbidden', 403, 'FORBIDDEN');
    }
  }
  try {
    const status = await getStorageStatus();
    return sendSuccess(res, {
      driver: status.driver,
      configured: status.configured,
      healthy: status.healthy,
    });
  } catch {
    return sendError(res, 'Storage status check failed', 500);
  }
});

export default router;
