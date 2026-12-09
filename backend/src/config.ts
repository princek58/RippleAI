import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Project root resolution for consistent default paths
const backendRootDir = path.resolve(__dirname, '..');

export interface UploadLimits {
  maxZipSizeBytes: number;
  maxFilesCount: number;
  maxUncompressedSizeBytes: number;
  maxSingleFileSizeBytes: number;
  maxCompressionRatio: number;
}

let customUploadLimits: Partial<UploadLimits> = {};

export function setUploadLimits(limits: Partial<UploadLimits>): void {
  customUploadLimits = { ...limits };
}

export function resetUploadLimits(): void {
  customUploadLimits = {};
}

export function getUploadLimits(): UploadLimits {
  return {
    maxZipSizeBytes:
      customUploadLimits.maxZipSizeBytes ??
      (process.env.MAX_ZIP_SIZE_BYTES
        ? parseInt(process.env.MAX_ZIP_SIZE_BYTES, 10)
        : 50 * 1024 * 1024), // 50 MB
    maxFilesCount:
      customUploadLimits.maxFilesCount ??
      (process.env.MAX_FILES_COUNT ? parseInt(process.env.MAX_FILES_COUNT, 10) : 5000),
    maxUncompressedSizeBytes:
      customUploadLimits.maxUncompressedSizeBytes ??
      (process.env.MAX_UNCOMPRESSED_SIZE_BYTES
        ? parseInt(process.env.MAX_UNCOMPRESSED_SIZE_BYTES, 10)
        : 200 * 1024 * 1024), // 200 MB
    maxSingleFileSizeBytes:
      customUploadLimits.maxSingleFileSizeBytes ??
      (process.env.MAX_SINGLE_FILE_SIZE_BYTES
        ? parseInt(process.env.MAX_SINGLE_FILE_SIZE_BYTES, 10)
        : 5 * 1024 * 1024), // 5 MB
    maxCompressionRatio:
      customUploadLimits.maxCompressionRatio ??
      (process.env.MAX_COMPRESSION_RATIO
        ? parseInt(process.env.MAX_COMPRESSION_RATIO, 10)
        : 100), // 100:1 ratio limit
  };
}

let customStoragePath: string | null = null;
let customTempStoragePath: string | null = null;
let customStorageDriver: 'local' | 's3' | null = null;

export function setStorageDriverForTest(driver: 'local' | 's3' | null): void {
  customStorageDriver = driver;
}

export const config = {
  get accountsEnforced(): boolean {
    return process.env.ACCOUNTS_ENFORCED === 'true';
  },
  get signupEnabled(): boolean {
    return process.env.SIGNUP_ENABLED !== 'false';
  },
  get emailRequiredAtSignup(): boolean {
    return process.env.EMAIL_REQUIRED_AT_SIGNUP !== 'false';
  },
  get disposableEmailBlock(): boolean {
    return process.env.DISPOSABLE_EMAIL_BLOCK !== 'false';
  },
  get publicBaseUrl(): string {
    return (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
  },
  get mailDriver(): string {
    return process.env.MAIL_DRIVER || 'outbox';
  },
  get mailFrom(): string {
    return process.env.MAIL_FROM || 'Ripple AI <no-reply@ripple.local>';
  },
  get mailOutboxDir(): string {
    const raw = process.env.MAIL_OUTBOX_DIR;
    if (raw) {
      return path.isAbsolute(raw) ? raw : path.resolve(backendRootDir, raw);
    }
    return path.resolve(backendRootDir, 'data', 'outbox');
  },
  get port(): number {
    return process.env.PORT ? parseInt(process.env.PORT, 10) : 4000;
  },
  get nodeEnv(): string {
    return process.env.NODE_ENV || 'development';
  },
  get defaultDbPath(): string {
    return path.resolve(backendRootDir, 'data', 'ripple.db');
  },
  get dbPath(): string {
    const raw = process.env.DB_PATH || process.env.DATABASE_PATH;
    if (raw) {
      return path.isAbsolute(raw) ? raw : path.resolve(backendRootDir, raw);
    }
    return path.resolve(backendRootDir, 'data', 'ripple.db');
  },
  set storagePath(val: string) {
    customStoragePath = val;
  },
  get storagePath(): string {
    const raw = customStoragePath || process.env.STORAGE_PATH;
    if (raw) {
      return path.isAbsolute(raw) ? raw : path.resolve(backendRootDir, raw);
    }
    return path.resolve(backendRootDir, 'storage');
  },
  set tempStoragePath(val: string) {
    customTempStoragePath = val;
  },
  get tempStoragePath(): string {
    const raw = customTempStoragePath || process.env.TEMP_STORAGE_PATH;
    if (raw) {
      return path.isAbsolute(raw) ? raw : path.resolve(backendRootDir, raw);
    }
    return path.resolve(backendRootDir, 'storage', 'tmp');
  },
  get corsOrigin(): string {
    if (process.env.CORS_ORIGIN !== undefined) {
      return process.env.CORS_ORIGIN;
    }
    if (process.env.NODE_ENV === 'production') {
      return '';
    }
    return process.env.FRONTEND_URL || 'http://localhost:3000';
  },
  get trustProxy(): boolean {
    return process.env.TRUST_PROXY === 'true';
  },
  get frontendDistPath(): string {
    return (
      process.env.FRONTEND_DIST_PATH ||
      path.resolve(backendRootDir, '..', 'frontend', 'dist')
    );
  },
  get jsonBodyLimit(): string {
    return process.env.JSON_BODY_LIMIT || '1mb';
  },

  get githubCodeloadBase(): string {
    return process.env.GITHUB_CODELOAD_BASE || 'https://codeload.github.com';
  },

  get upload(): UploadLimits {
    return getUploadLimits();
  },
  get storageDriver(): 'local' | 's3' {
    if (customStorageDriver) return customStorageDriver;
    const raw = (process.env.STORAGE_DRIVER || 'local').toLowerCase();
    return raw === 's3' ? 's3' : 'local';
  },
  get s3Endpoint(): string {
    return process.env.S3_ENDPOINT || '';
  },
  get s3Region(): string {
    return process.env.S3_REGION || 'auto';
  },
  get s3Bucket(): string {
    return process.env.S3_BUCKET || '';
  },
  get s3AccessKeyId(): string {
    return process.env.S3_ACCESS_KEY_ID || '';
  },
  get s3SecretAccessKey(): string {
    return process.env.S3_SECRET_ACCESS_KEY || '';
  },
  get s3Prefix(): string {
    const raw = process.env.S3_PREFIX || '';
    if (!raw) return '';
    return raw.endsWith('/') ? raw : `${raw}/`;
  },
  get pythonAnalysis(): boolean {
    return process.env.PYTHON_ANALYSIS !== 'false';
  },
  get moduleRuleGeneric(): boolean {
    return process.env.MODULE_RULE_GENERIC !== 'false';
  },
  get quotasEnabled(): boolean {
    return process.env.QUOTAS_ENABLED === 'true';
  },
  get maxProjectsPerUser(): number {
    const raw = parseInt(process.env.MAX_PROJECTS_PER_USER || '5', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : 5;
  },
  get aiQuestionsPerHourPerUser(): number {
    const raw = parseInt(process.env.AI_QUESTIONS_PER_HOUR_PER_USER || '20', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : 20;
  },
};

export interface FeatureFlagDescriptor {
  name: string;
  defaultValue: string;
  purpose: string;
}

export const REGISTERED_FEATURE_FLAGS: FeatureFlagDescriptor[] = [
  { name: 'ACCOUNTS_ENFORCED', defaultValue: 'false', purpose: 'Require login and per-user project ownership' },
  { name: 'SIGNUP_ENABLED', defaultValue: 'true', purpose: 'Allow new account registration' },
  { name: 'EMAIL_REQUIRED_AT_SIGNUP', defaultValue: 'true', purpose: 'Require confirmed email for mutations and AI chat' },
  { name: 'DISPOSABLE_EMAIL_BLOCK', defaultValue: 'true', purpose: 'Reject disposable email domains during signup' },
  { name: 'TRUST_PROXY', defaultValue: 'false', purpose: 'Trust X-Forwarded-* proxy headers on Render/Cloudflare' },
  { name: 'STORAGE_DRIVER', defaultValue: 'local', purpose: 'Select local disk or s3 remote object storage' },
  { name: 'PYTHON_ANALYSIS', defaultValue: 'true', purpose: 'Enable Python AST, import, env, and web-route analysis' },
  { name: 'MODULE_RULE_GENERIC', defaultValue: 'true', purpose: 'Group non-ERP codebases into directory modules' },
  { name: 'HYGIENE_CHECKS', defaultValue: 'true', purpose: 'Run dependency, lockfile, CI, and Dockerfile hygiene checks' },
  { name: 'RESPONSE_SHAPE_CHECK', defaultValue: 'true', purpose: 'Check frontend JSON property reads against Express handlers' },
  { name: 'DOCS_GEN', defaultValue: 'true', purpose: 'Enable offline README/API/ENV project documentation drafts' },
  { name: 'QUOTAS_ENABLED', defaultValue: 'false', purpose: 'Enforce per-user project and hourly AI chat limits' },
  { name: 'MAX_PROJECTS_PER_USER', defaultValue: '5', purpose: 'Maximum private non-sample projects per regular user' },
  { name: 'AI_QUESTIONS_PER_HOUR_PER_USER', defaultValue: '20', purpose: 'Hourly AI chat limit per regular user' },
  { name: 'LITESTREAM_ENABLED', defaultValue: 'false', purpose: 'Restore and replicate SQLite WAL to S3/B2 via Litestream' },
];

export default config;
