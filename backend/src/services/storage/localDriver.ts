import type { Readable } from 'node:stream';
import type { StorageBackend, StorageHeadResult } from './types.js';

/**
 * LocalDriver provides a no-op storage backend when STORAGE_DRIVER=local.
 * Preserves existing local-disk behaviour without remote storage dependencies.
 */
export class LocalDriver implements StorageBackend {
  async putObject(
    _key: string,
    _data: Buffer | Readable,
    _size?: number,
    _contentType?: string
  ): Promise<void> {
    // No-op for local driver: project files remain on local ephemeral disk
  }

  async getObjectStream(_key: string): Promise<Readable> {
    throw new Error('LocalDriver does not support remote object retrieval');
  }

  async headObject(_key: string): Promise<StorageHeadResult | null> {
    return null;
  }

  async deleteObject(_key: string): Promise<void> {
    // No-op for local driver
  }

  async deletePrefix(_prefix: string): Promise<void> {
    // No-op for local driver
  }

  async listPrefix(_prefix: string): Promise<string[]> {
    return [];
  }
}

