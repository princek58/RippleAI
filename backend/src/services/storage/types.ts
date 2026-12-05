import type { Readable } from 'node:stream';

export interface StorageHeadResult {
  size: number;
  contentType?: string;
  lastModified?: Date;
}

export interface StorageBackend {
  putObject(
    key: string,
    data: Buffer | Readable,
    size?: number,
    contentType?: string
  ): Promise<void>;
  getObjectStream(key: string): Promise<Readable>;
  headObject(key: string): Promise<StorageHeadResult | null>;
  deleteObject(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
  listPrefix(prefix: string): Promise<string[]>;
}

export interface StorageStatus {
  driver: 'local' | 's3';
  configured: boolean;
  healthy: boolean | null;
}

export interface SourceMetadata {
  sha256: string;
  size: number;
  createdAt: string;
  fileCountExtracted: number;
}

export type EnsureProjectFilesResult = 'present' | 'hydrated' | 'missing';

export class StorageUnavailableError extends Error {
  public readonly code = 'STORAGE_UNAVAILABLE';
  public readonly statusCode = 503;

  constructor(message = 'Project file storage is temporarily unavailable') {
    super(message);
    this.name = 'StorageUnavailableError';
    Object.setPrototypeOf(this, StorageUnavailableError.prototype);
  }
}

export class ProjectRestoringError extends Error {
  public readonly code = 'PROJECT_RESTORING';
  public readonly statusCode = 503;
  public readonly retryAfter: number = 5;

  constructor(
    message = 'Project files are currently being restored from remote storage. Please retry in a few moments [PROJECT_RESTORING]'
  ) {
    super(message);
    this.name = 'ProjectRestoringError';
    Object.setPrototypeOf(this, ProjectRestoringError.prototype);
  }
}

