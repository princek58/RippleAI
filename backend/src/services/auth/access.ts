import type { Request, Response, NextFunction } from 'express';
import config from '../../config.js';
import { getDatabase } from '../../db/connection.js';
import { ProjectsRepository } from '../../db/projectsRepository.js';
import type { Project, AuthUser } from '../../types.js';
import { sendError } from '../../utils/response.js';

export class AccessError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code?: string
  ) {
    super(message);
    this.name = 'AccessError';
  }
}

export class AuthRequiredError extends AccessError {
  constructor(message = 'Login required [AUTH_REQUIRED]') {
    super(message, 401, 'AUTH_REQUIRED');
    this.name = 'AuthRequiredError';
  }
}

export class ProjectNotFoundError extends AccessError {
  constructor(entity = 'Project') {
    super(`${entity} not found`, 404);
    this.name = 'ProjectNotFoundError';
  }
}

export class PublicProjectReadonlyError extends AccessError {
  constructor(message = 'This sample project is read-only [PUBLIC_PROJECT_READONLY]') {
    super(message, 403, 'PUBLIC_PROJECT_READONLY');
    this.name = 'PublicProjectReadonlyError';
  }
}

export class ForbiddenError extends AccessError {
  constructor(message = 'Forbidden [FORBIDDEN]') {
    super(message, 403, 'FORBIDDEN');
    this.name = 'ForbiddenError';
  }
}

export type AccessMode = 'read' | 'write' | 'delete' | 'chat_delete';
export type EntityType = 'project' | 'finding' | 'fix' | 'report';

export interface AccessCheckMetadata {
  mode: AccessMode;
  entityType: EntityType;
}

/**
 * Resolves project access for the given request and projectId.
 * If accounts enforcement is disabled, simply checks project existence.
 * If enabled, enforces authentication, visibility, and role/mode restrictions.
 */
export function resolveProjectAccess(
  req: Request,
  projectId: string,
  mode: AccessMode
): Project {
  const db = getDatabase();
  const repo = new ProjectsRepository(db);
  const project = repo.findById(projectId);

  if (!config.accountsEnforced) {
    if (!project) {
      throw new ProjectNotFoundError('Project');
    }
    return project;
  }

  // When accounts are enforced:
  const user = (req as any).user as AuthUser | null | undefined;
  if (!user) {
    throw new AuthRequiredError();
  }

  if (!project) {
    throw new ProjectNotFoundError('Project');
  }

  const isOwner = Boolean(project.owner_id && project.owner_id === user.id);
  const isPublic = Boolean(project.is_public);
  const isAdmin = user.role === 'admin';

  // Visibility: owner, public, or admin
  if (!isOwner && !isPublic && !isAdmin) {
    // Return 404 to avoid leaking project existence
    throw new ProjectNotFoundError('Project');
  }

  // Permission checks by mode
  if (mode === 'read') {
    return project;
  }

  if (mode === 'chat_delete') {
    // Chat delete on public project is allowed (will delete only caller's messages)
    if (isPublic) {
      return project;
    }
    // On private projects, only owner or admin can clear chat
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError();
    }
    return project;
  }

  if (mode === 'write') {
    if (isPublic) {
      throw new PublicProjectReadonlyError();
    }
    // Admin sees all projects for read and can delete, but does NOT get write access to other users' projects
    if (!isOwner) {
      throw new ForbiddenError();
    }
    return project;
  }

  if (mode === 'delete') {
    if (isPublic) {
      throw new PublicProjectReadonlyError();
    }
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError();
    }
    return project;
  }

  return project;
}

/**
 * Resolves access to a finding by joining with its project.
 */
export function resolveFindingAccess(
  req: Request,
  findingId: string,
  mode: AccessMode
): { finding: any; project: Project } {
  const db = getDatabase();
  const finding = db.prepare('SELECT * FROM findings WHERE id = ?').get(findingId) as any;
  if (!finding) {
    throw new ProjectNotFoundError('Finding');
  }

  try {
    const project = resolveProjectAccess(req, finding.project_id, mode);
    return { finding, project };
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      // Mask existence if project is invisible
      throw new ProjectNotFoundError('Finding');
    }
    throw err;
  }
}

/**
 * Resolves access to a fix by joining with its finding and project.
 */
export function resolveFixAccess(
  req: Request,
  fixId: string,
  mode: AccessMode
): { fix: any; project: Project } {
  const db = getDatabase();
  const fix = db
    .prepare(
      `SELECT fx.*, f.project_id 
       FROM fixes fx 
       JOIN findings f ON fx.finding_id = f.id 
       WHERE fx.id = ?`
    )
    .get(fixId) as any;

  if (!fix) {
    throw new ProjectNotFoundError('Fix');
  }

  try {
    const project = resolveProjectAccess(req, fix.project_id, mode);
    return { fix, project };
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      throw new ProjectNotFoundError('Fix');
    }
    throw err;
  }
}

/**
 * Resolves access to a report by joining with its project.
 */
export function resolveReportAccess(
  req: Request,
  reportId: string,
  mode: AccessMode
): { report: any; project: Project } {
  const db = getDatabase();
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as any;
  if (!report) {
    throw new ProjectNotFoundError('Report');
  }

  try {
    const project = resolveProjectAccess(req, report.project_id, mode);
    return { report, project };
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      throw new ProjectNotFoundError('Report');
    }
    throw err;
  }
}

export function handleAccessError(res: Response, err: unknown): Response | boolean {
  if (err instanceof AccessError) {
    return sendError(res, err.message, err.statusCode, err.code);
  }
  return false;
}

/**
 * Express middleware factory enforcing access control.
 * Attaches `_accessCheck` metadata so tests can verify coverage across all routes.
 */
export function requireAccess(
  mode: AccessMode,
  entityType: EntityType = 'project'
) {
  const middleware = (req: Request, res: Response, next: NextFunction) => {
    // If not enforced, proceed directly
    if (!config.accountsEnforced) {
      return next();
    }

    const id = req.params.id;
    if (id === 'general' && entityType === 'project') {
      if (!(req as any).user) {
        return sendError(res, 'Login required [AUTH_REQUIRED]', 401, 'AUTH_REQUIRED');
      }
      return next();
    }

    if (!id) {
      return next();
    }

    try {
      if (entityType === 'project') {
        const project = resolveProjectAccess(req, id, mode);
        (req as any).project = project;
      } else if (entityType === 'finding') {
        const { finding, project } = resolveFindingAccess(req, id, mode);
        (req as any).finding = finding;
        (req as any).project = project;
      } else if (entityType === 'fix') {
        const { fix, project } = resolveFixAccess(req, id, mode);
        (req as any).fix = fix;
        (req as any).project = project;
      } else if (entityType === 'report') {
        const { report, project } = resolveReportAccess(req, id, mode);
        (req as any).report = report;
        (req as any).project = project;
      }
      return next();
    } catch (err) {
      if (err instanceof AccessError) {
        return sendError(res, err.message, err.statusCode, err.code);
      }
      return next(err);
    }
  };

  (middleware as any)._accessCheck = { mode, entityType } as AccessCheckMetadata;
  return middleware;
}
