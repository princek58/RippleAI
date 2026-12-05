import { Readable } from 'node:stream';
import config from '../../config.js';
import {
  StorageUnavailableError,
  type StorageBackend,
  type StorageHeadResult,
} from './types.js';

export interface S3DriverOptions {
  endpoint?: string;
  region?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle?: boolean;
  requestChecksumCalculation?: 'WHEN_SUPPORTED' | 'WHEN_REQUIRED';
  responseChecksumValidation?: 'WHEN_SUPPORTED' | 'WHEN_REQUIRED';
  timeoutMs?: number;
  maxAttempts?: number;
  client?: any; // injected mock for testing
}

export const s3ModuleTracker = {
  loadCount: 0,
  reset(): void {
    this.loadCount = 0;
  },
};

export function redactSensitive(message: string, secrets: Array<string | undefined | null> = []): string {
  if (!message) return '';
  let cleaned = message;

  // Redact known secrets from config
  for (const s of secrets) {
    if (s && s.trim().length > 3) {
      const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(escaped, 'gi'), '[REDACTED]');
    }
  }

  // Redact query parameter credentials & signatures
  cleaned = cleaned.replace(/(X-Amz-Signature|X-Amz-Credential|AWSAccessKeyId|Signature|access_token|key|secret)=[^&\s]+/gi, '$1=[REDACTED]');

  // Redact Authorization headers / bearer tokens
  cleaned = cleaned.replace(/(AWS4-HMAC-SHA256\s+Credential=)[^,\s]+/gi, '$1[REDACTED]');
  cleaned = cleaned.replace(/(Bearer\s+)[a-zA-Z0-9._-]+/gi, '$1[REDACTED]');

  // Redact basic auth URLs
  cleaned = cleaned.replace(/https?:\/\/[^:]+:[^@]+@/gi, 'https://[REDACTED]@');

  return cleaned;
}

export class S3Driver implements StorageBackend {
  private clientPromise: Promise<any> | null = null;
  private readonly options: S3DriverOptions;

  constructor(options?: S3DriverOptions) {
    this.options = {
      endpoint: options?.endpoint ?? config.s3Endpoint,
      region: options?.region ?? config.s3Region,
      bucket: options?.bucket ?? config.s3Bucket,
      accessKeyId: options?.accessKeyId ?? config.s3AccessKeyId,
      secretAccessKey: options?.secretAccessKey ?? config.s3SecretAccessKey,
      forcePathStyle:
        options?.forcePathStyle ?? Boolean(options?.endpoint ?? config.s3Endpoint),
      requestChecksumCalculation:
        options?.requestChecksumCalculation ?? 'WHEN_REQUIRED',
      responseChecksumValidation:
        options?.responseChecksumValidation ?? 'WHEN_REQUIRED',
      timeoutMs:
        options?.timeoutMs ??
        (process.env.S3_TIMEOUT_MS ? parseInt(process.env.S3_TIMEOUT_MS, 10) : 90000),
      maxAttempts: options?.maxAttempts ?? 3,
      client: options?.client,
    };
  }

  public getResolvedOptions(): Readonly<S3DriverOptions> {
    return { ...this.options };
  }

  private async getClient(): Promise<{ client: any; s3: any }> {
    if (this.options.client) {
      s3ModuleTracker.loadCount++;
      const s3 = await import('@aws-sdk/client-s3');
      return { client: this.options.client, s3 };
    }

    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        s3ModuleTracker.loadCount++;
        const s3 = await import('@aws-sdk/client-s3');
        const client = new s3.S3Client({
          endpoint: this.options.endpoint || undefined,
          region: this.options.region || 'auto',
          forcePathStyle: this.options.forcePathStyle,
          maxAttempts: this.options.maxAttempts,
          requestChecksumCalculation: this.options.requestChecksumCalculation,
          responseChecksumValidation: this.options.responseChecksumValidation,
          credentials:
            this.options.accessKeyId && this.options.secretAccessKey
              ? {
                  accessKeyId: this.options.accessKeyId,
                  secretAccessKey: this.options.secretAccessKey,
                }
              : undefined,
        });
        return { client, s3 };
      })();
    }

    return this.clientPromise;
  }

  private sanitizeError(err: any): StorageUnavailableError {
    const rawMsg = err?.message || 'Remote storage operation failed';
    const redacted = redactSensitive(rawMsg, [
      this.options.secretAccessKey,
      this.options.accessKeyId,
      config.s3SecretAccessKey,
      config.s3AccessKeyId,
    ]);
    return new StorageUnavailableError(redacted);
  }

  private async executeWithTimeout<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error(`Storage operation timed out after ${this.options.timeoutMs}ms`));
    }, this.options.timeoutMs);

    try {
      return await operation(controller.signal);
    } catch (err: any) {
      if (err instanceof StorageUnavailableError) throw err;
      throw this.sanitizeError(err);
    } finally {
      clearTimeout(timer);
    }
  }

  async putObject(
    key: string,
    data: Buffer | Readable,
    size?: number,
    contentType?: string
  ): Promise<void> {
    const { client, s3 } = await this.getClient();
    const bucket = this.options.bucket;

    await this.executeWithTimeout(async (signal) => {
      const command = new s3.PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: data,
        ContentLength: size,
        ContentType: contentType || 'application/octet-stream',
      });
      await client.send(command, { abortSignal: signal });
    });
  }

  async getObjectStream(key: string): Promise<Readable> {
    const { client, s3 } = await this.getClient();
    const bucket = this.options.bucket;

    return await this.executeWithTimeout(async (signal) => {
      const command = new s3.GetObjectCommand({
        Bucket: bucket,
        Key: key,
      });
      const response = await client.send(command, { abortSignal: signal });
      if (!response.Body) {
        throw new StorageUnavailableError(`Empty body returned for object ${key}`);
      }
      return response.Body as Readable;
    });
  }

  async headObject(key: string): Promise<StorageHeadResult | null> {
    const { client, s3 } = await this.getClient();
    const bucket = this.options.bucket;

    return await this.executeWithTimeout(async (signal) => {
      try {
        const command = new s3.HeadObjectCommand({
          Bucket: bucket,
          Key: key,
        });
        const res = await client.send(command, { abortSignal: signal });
        return {
          size: res.ContentLength ?? 0,
          contentType: res.ContentType,
          lastModified: res.LastModified,
        };
      } catch (err: any) {
        // 404 / NotFound / NoSuchKey -> null
        if (
          err?.name === 'NotFound' ||
          err?.name === 'NoSuchKey' ||
          err?.$metadata?.httpStatusCode === 404 ||
          (err?.message &&
            (err.message.includes('NotFound') ||
              err.message.includes('NoSuchKey') ||
              err.message.includes('404')))
        ) {
          return null;
        }
        throw err;
      }
    });
  }

  async deleteObject(key: string): Promise<void> {
    const { client, s3 } = await this.getClient();
    const bucket = this.options.bucket;

    await this.executeWithTimeout(async (signal) => {
      const command = new s3.DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      });
      await client.send(command, { abortSignal: signal });
    });
  }

  async listPrefix(prefix: string): Promise<string[]> {
    const { client, s3 } = await this.getClient();
    const bucket = this.options.bucket;
    const keys: string[] = [];
    let continuationToken: string | undefined = undefined;

    do {
      const currentToken: string | undefined = continuationToken;
      const pageResult: any = await this.executeWithTimeout<any>(async (signal) => {
        const command: any = new s3.ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: currentToken,
        });
        return await client.send(command, { abortSignal: signal });
      });

      if (pageResult.Contents) {
        for (const item of pageResult.Contents) {
          if (item.Key) {
            keys.push(item.Key);
          }
        }
      }

      continuationToken = pageResult.IsTruncated ? pageResult.NextContinuationToken : undefined;
    } while (continuationToken);

    return keys;
  }

  async deletePrefix(prefix: string): Promise<void> {
    const keys = await this.listPrefix(prefix);
    if (keys.length === 0) return;

    const { client, s3 } = await this.getClient();
    const bucket = this.options.bucket;

    // Delete in chunks of 1000 (S3 DeleteObjects limit)
    for (let i = 0; i < keys.length; i += 1000) {
      const chunk = keys.slice(i, i + 1000);
      await this.executeWithTimeout(async (signal) => {
        const command = new s3.DeleteObjectsCommand({
          Bucket: bucket,
          Delete: {
            Objects: chunk.map((k) => ({ Key: k })),
            Quiet: true,
          },
        });
        await client.send(command, { abortSignal: signal });
      });
    }
  }
}
