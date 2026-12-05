import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';
import config from '../../config.js';
import { extractZip } from '../../analysis/zip/extractor.js';
import { isEnvFile, sanitizeEnvContent } from '../../analysis/zip/sanitizer.js';
import yazl from 'yazl';
import yauzl from 'yauzl';
import { LocalDriver } from './localDriver.js';
import { S3Driver } from './s3Driver.js';
import {
  StorageUnavailableError,
  ProjectRestoringError,
  type StorageBackend,
  type StorageStatus,
  type SourceMetadata,
  type EnsureProjectFilesResult,
} from './types.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateProjectId(projectId: string): void {
  if (!projectId || !UUID_REGEX.test(projectId)) {
    throw new StorageUnavailableError(`Invalid project ID format: must be a valid UUID`);
  }
}

let customBackend: StorageBackend | null = null;
const hydrationLocks = new Map<string, Promise<'hydrated'>>();
let s3HealthCache: { healthy: boolean; expiresAt: number } | null = null;

export function clearStorageStatusCacheForTest(): void {
  s3HealthCache = null;
}

export function setCustomStorageBackend(backend: StorageBackend | null): void {
  customBackend = backend;
  s3HealthCache = null;
}

export function getStorageBackend(): StorageBackend {
  if (customBackend) return customBackend;
  if (config.storageDriver === 's3') {
    return new S3Driver();
  }
  return new LocalDriver();
}

function getRemotePrefix(): string {
  return config.s3Prefix || '';
}

function sourceZipKey(projectId: string): string {
  return `${getRemotePrefix()}projects/${projectId}/source.zip`;
}

function sourceMetadataKey(projectId: string): string {
  return `${getRemotePrefix()}projects/${projectId}/source.json`;
}

function overlayPrefix(projectId: string): string {
  return `${getRemotePrefix()}projects/${projectId}/overlay/`;
}

function overlayKey(projectId: string, relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  return `${overlayPrefix(projectId)}${normalized}`;
}

export async function buildStoredSourceZip(input: string): Promise<Buffer> {
  if (!fs.existsSync(input)) {
    throw new StorageUnavailableError(`Cannot build source zip: path does not exist at ${input}`);
  }

  const stat = fs.statSync(input);
  const zipfile = new yazl.ZipFile();

  if (stat.isDirectory()) {
    function walk(dir: string, baseDir: string) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const ent of entries) {
        const full = path.join(dir, ent.name);
        const rel = path.relative(baseDir, full).split(path.sep).join('/');
        if (ent.isDirectory()) {
          walk(full, baseDir);
        } else {
          if (isEnvFile(rel)) {
            const rawContent = fs.readFileSync(full, 'utf8');
            const sanitized = sanitizeEnvContent(rawContent);
            const fileStat = fs.statSync(full);
            zipfile.addBuffer(Buffer.from(sanitized, 'utf8'), rel, { mtime: fileStat.mtime });
          } else {
            zipfile.addFile(full, rel);
          }
        }
      }
    }
    walk(input, input);
  } else {
    const zipEntries = await new Promise<{ entry: yauzl.Entry; buffer: Buffer }[]>((resolve, reject) => {
      yauzl.open(input, { lazyEntries: true, autoClose: true }, (err, zip) => {
        if (err || !zip) return reject(err || new Error('Failed to open zip'));
        const collected: { entry: yauzl.Entry; buffer: Buffer }[] = [];

        zip.on('error', reject);
        zip.on('entry', (entry: yauzl.Entry) => {
          if (entry.fileName.endsWith('/')) {
            zip.readEntry();
            return;
          }

          const segments = entry.fileName.split('/');
          const hasIgnoredDir = segments.some((seg) =>
            ['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', 'venv'].includes(seg)
          );
          if (hasIgnoredDir) {
            zip.readEntry();
            return;
          }

          zip.openReadStream(entry, (streamErr, stream) => {
            if (streamErr || !stream) return reject(streamErr || new Error('Failed stream'));
            const chunks: Buffer[] = [];
            stream.on('data', (c: Buffer) => chunks.push(c));
            stream.on('error', reject);
            stream.on('end', () => {
              collected.push({ entry, buffer: Buffer.concat(chunks) });
              zip.readEntry();
            });
          });
        });

        zip.on('end', () => resolve(collected));
        zip.readEntry();
      });
    });

    for (const { entry, buffer } of zipEntries) {
      if (isEnvFile(entry.fileName)) {
        const rawContent = buffer.toString('utf8');
        const sanitized = sanitizeEnvContent(rawContent);
        zipfile.addBuffer(Buffer.from(sanitized, 'utf8'), entry.fileName, {
          mtime: entry.getLastModDate(),
        });
      } else {
        zipfile.addBuffer(buffer, entry.fileName, {
          mtime: entry.getLastModDate(),
        });
      }
    }
  }

  zipfile.end();

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    zipfile.outputStream.on('data', (c: Buffer) => chunks.push(c));
    zipfile.outputStream.on('error', reject);
    zipfile.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

export async function saveSource(
  projectId: string,
  localZipPath: string,
  fileCountExtracted: number = 0
): Promise<void> {
  validateProjectId(projectId);

  if (config.storageDriver === 'local' && !customBackend) {
    return;
  }

  const backend = getStorageBackend();
  if (backend instanceof LocalDriver) {
    return;
  }

  try {
    const zipBuffer = await buildStoredSourceZip(localZipPath);
    const hash = crypto.createHash('sha256').update(zipBuffer).digest('hex');
    const size = zipBuffer.length;

    // 1. Upload source.zip
    await backend.putObject(
      sourceZipKey(projectId),
      zipBuffer,
      size,
      'application/zip'
    );

    // 2. Upload source.json
    const metadata: SourceMetadata = {
      sha256: hash,
      size,
      createdAt: new Date().toISOString(),
      fileCountExtracted,
    };

    const metaBuffer = Buffer.from(JSON.stringify(metadata, null, 2), 'utf-8');
    await backend.putObject(
      sourceMetadataKey(projectId),
      metaBuffer,
      metaBuffer.length,
      'application/json'
    );
  } catch (err: any) {
    if (err instanceof StorageUnavailableError) throw err;
    throw new StorageUnavailableError(err?.message || 'Failed to save source archive to storage');
  }
}

export async function recordOverlay(
  projectId: string,
  relativePath: string,
  absolutePath: string
): Promise<void> {
  validateProjectId(projectId);

  if (config.storageDriver === 'local' && !customBackend) {
    return;
  }

  const backend = getStorageBackend();
  if (backend instanceof LocalDriver) {
    return;
  }

  try {
    if (!fs.existsSync(absolutePath)) {
      throw new StorageUnavailableError(`Overlay file not found at ${absolutePath}`);
    }

    const content = fs.readFileSync(absolutePath);
    const key = overlayKey(projectId, relativePath);

    await backend.putObject(key, content, content.length, 'application/octet-stream');
  } catch (err: any) {
    if (err instanceof StorageUnavailableError) throw err;
    throw new StorageUnavailableError(err?.message || 'Failed to record file overlay to storage');
  }
}

export async function ensureProjectFiles(
  projectId: string
): Promise<EnsureProjectFilesResult> {
  validateProjectId(projectId);

  const storageBase = path.resolve(config.storagePath);
  const projectDir = path.resolve(storageBase, projectId);
  const targetFilesDir = path.resolve(projectDir, 'files');

  // 1. Check if files directory already exists locally and is non-empty
  if (fs.existsSync(targetFilesDir)) {
    try {
      const entries = fs.readdirSync(targetFilesDir);
      if (entries.length > 0) {
        return 'present';
      }
    } catch {}
  }

  // 2. If driver is local and no custom backend injected, cannot hydrate
  if (config.storageDriver === 'local' && !customBackend) {
    return 'missing';
  }

  const backend = getStorageBackend();
  if (backend instanceof LocalDriver) {
    return 'missing';
  }

  // 3. Check if remote source.json exists
  const metaHead = await backend.headObject(sourceMetadataKey(projectId));
  if (!metaHead) {
    return 'missing';
  }

  // 4. Hydration with per-project lock
  let hydrationPromise = hydrationLocks.get(projectId);
  if (!hydrationPromise) {
    hydrationPromise = (async (): Promise<'hydrated'> => {
      const stagingDir = path.resolve(projectDir, `.staging_${crypto.randomUUID()}`);
      try {
        fs.mkdirSync(stagingDir, { recursive: true });

        // Fetch source.json to obtain expected SHA-256
        const metaStream = await backend.getObjectStream(sourceMetadataKey(projectId));
        const metaChunks: Buffer[] = [];
        for await (const chunk of metaStream) {
          metaChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const metaJson: SourceMetadata = JSON.parse(Buffer.concat(metaChunks).toString('utf-8'));

        // Download source.zip
        const downloadedZipPath = path.join(stagingDir, 'source.zip');
        const zipStream = await backend.getObjectStream(sourceZipKey(projectId));
        const fileOut = createWriteStream(downloadedZipPath);

        const hash = crypto.createHash('sha256');
        zipStream.on('data', (chunk) => hash.update(chunk));

        await pipeline(zipStream, fileOut);

        const computedSha = hash.digest('hex');
        if (computedSha !== metaJson.sha256) {
          throw new StorageUnavailableError(
            `Integrity verification failed for project archive: SHA-256 mismatch`
          );
        }

        // Extract ZIP using standard extractor into staging/extracted (preserve exact archive paths)
        const extractedDir = path.join(stagingDir, 'extracted');
        await extractZip(downloadedZipPath, extractedDir, undefined, { stripTopLevel: false });

        // Apply fix overlays
        const prefix = overlayPrefix(projectId);
        const overlayKeys = await backend.listPrefix(prefix);

        for (const oKey of overlayKeys) {
          const relPath = oKey.slice(prefix.length).replace(/\\/g, '/');
          if (!relPath) continue;

          // Path safety check on overlay relative path
          if (relPath.includes('..') || path.isAbsolute(relPath)) {
            continue;
          }

          const overlayStream = await backend.getObjectStream(oKey);
          const overlayChunks: Buffer[] = [];
          for await (const c of overlayStream) {
            overlayChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
          }
          const overlayData = Buffer.concat(overlayChunks);

          const targetOverlayPath = path.resolve(extractedDir, relPath);
          if (!targetOverlayPath.startsWith(path.resolve(extractedDir) + path.sep)) {
            continue;
          }

          fs.mkdirSync(path.dirname(targetOverlayPath), { recursive: true });
          fs.writeFileSync(targetOverlayPath, overlayData);
        }

        // Atomic rename of extracted directory to targetFilesDir
        fs.mkdirSync(projectDir, { recursive: true });
        if (fs.existsSync(targetFilesDir)) {
          fs.rmSync(targetFilesDir, { recursive: true, force: true });
        }

        try {
          fs.renameSync(extractedDir, targetFilesDir);
        } catch {
          // Fallback for Windows EPERM/EBUSY
          fs.cpSync(extractedDir, targetFilesDir, { recursive: true });
          fs.rmSync(extractedDir, { recursive: true, force: true });
        }

        // Cleanup staging directory
        try {
          fs.rmSync(stagingDir, { recursive: true, force: true });
        } catch {}

        return 'hydrated';
      } catch (err: any) {
        // Cleanup staging on any error
        if (fs.existsSync(stagingDir)) {
          try {
            fs.rmSync(stagingDir, { recursive: true, force: true });
          } catch {}
        }
        if (fs.existsSync(targetFilesDir)) {
          try {
            fs.rmSync(targetFilesDir, { recursive: true, force: true });
          } catch {}
        }

        if (err instanceof StorageUnavailableError) throw err;
        throw new StorageUnavailableError(
          err?.message || 'Failed to hydrate project files from remote storage'
        );
      }
    })();

    hydrationPromise
      .finally(() => {
        hydrationLocks.delete(projectId);
      })
      .catch(() => {});

    hydrationLocks.set(projectId, hydrationPromise);
  }

  const timeoutMs = parseInt(process.env.HYDRATE_WAIT_MS || '25000', 10);
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<'hydrated'>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new ProjectRestoringError(
          'Project files are currently being restored from remote storage. Please retry in a few moments [PROJECT_RESTORING]'
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([hydrationPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function deleteRemoteProject(projectId: string): Promise<void> {
  validateProjectId(projectId);

  if (config.storageDriver === 'local' && !customBackend) {
    return;
  }

  const backend = getStorageBackend();
  if (backend instanceof LocalDriver) {
    return;
  }

  try {
    const prefix = `${getRemotePrefix()}projects/${projectId}/`;
    await backend.deletePrefix(prefix);
  } catch (err: any) {
    // Non-fatal warning logged, does not throw
    console.warn(`[storage] Warning: failed to delete remote objects for project ${projectId}:`, err?.message);
  }
}

export async function getStorageStatus(): Promise<StorageStatus> {
  const driver = config.storageDriver;

  if (driver === 'local') {
    let healthy = false;
    try {
      fs.mkdirSync(config.storagePath, { recursive: true });
      fs.accessSync(config.storagePath, fs.constants.W_OK);
      healthy = true;
    } catch {
      healthy = false;
    }
    return {
      driver: 'local',
      configured: false,
      healthy,
    };
  }

  // driver === 's3'
  const hasEnvVars = Boolean(
    config.s3Endpoint &&
    config.s3Region &&
    config.s3Bucket &&
    config.s3AccessKeyId &&
    config.s3SecretAccessKey
  );
  const configured = Boolean(hasEnvVars || customBackend);

  if (!configured) {
    return {
      driver: 's3',
      configured: false,
      healthy: false,
    };
  }

  const now = Date.now();
  if (s3HealthCache && now < s3HealthCache.expiresAt) {
    return {
      driver: 's3',
      configured: true,
      healthy: s3HealthCache.healthy,
    };
  }

  let healthy = false;
  try {
    const backend = getStorageBackend();
    const timeoutPromise = new Promise<never>((_, reject) => {
      const t = setTimeout(() => reject(new Error('S3 health check timeout')), 5000);
      if (t.unref) t.unref();
    });
    await Promise.race([
      backend.headObject(`${getRemotePrefix()}healthcheck-probe`),
      timeoutPromise,
    ]);
    healthy = true;
  } catch {
    healthy = false;
  }

  s3HealthCache = { healthy, expiresAt: now + 30000 };

  return {
    driver: 's3',
    configured: true,
    healthy,
  };
}

