/**
 * ==============================================================================
 * VYNTRA STORAGE PROVIDER ABSTRACTION (Phase 6)
 * Resilient multi-backend storage abstraction (Local/Mock/Supabase Storage)
 * ==============================================================================
 */

import fs from 'fs';
import path from 'path';
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

export interface StorageUploadOptions {
  fileName: string;
  mimeType: string;
  folder?: string;
}

export interface StorageUploadResult {
  url: string;
  path: string;
  size: number;
}

export interface StorageProvider {
  name: string;
  upload(fileBuffer: Buffer | Uint8Array, options: StorageUploadOptions): Promise<StorageUploadResult>;
  delete(filePathOrUrl: string): Promise<boolean>;
  getPublicUrl(storagePath: string): string;
}

/**
 * Local storage for development: writes to `public/uploads`. Fails with a clear error where the
 * disk is read-only (serverless hosting), so set up Supabase Storage for production.
 */
export class LocalStorageProvider implements StorageProvider {
  name = 'local';
  private uploadsDir: string;

  constructor() {
    this.uploadsDir = path.join(process.cwd(), 'public', 'uploads');
  }

  private ensureUploadDir(folder: string = '') {
    const targetDir = folder ? path.join(this.uploadsDir, folder) : this.uploadsDir;
    try {
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
    } catch {
      // Ignored if sandboxed or read-only filesystem
    }
    return targetDir;
  }

  async upload(fileBuffer: Buffer | Uint8Array, options: StorageUploadOptions): Promise<StorageUploadResult> {
    const folder = options.folder || 'media';
    const safeBase = options.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const timestamp = Date.now();
    const uniqueFileName = `${timestamp}-${safeBase}`;
    const targetDir = this.ensureUploadDir(folder);
    const targetPath = path.join(targetDir, uniqueFileName);

    try {
      fs.writeFileSync(targetPath, fileBuffer);
    } catch {
      // Read-only hosting (e.g. serverless): fail loudly rather than hand back someone else's photo.
      throw new StorageError(
        'Photo upload is not set up on this server. Paste a photo link instead, or ask the admin to set up storage.'
      );
    }

    return {
      url: `/uploads/${folder}/${uniqueFileName}`,
      path: `${folder}/${uniqueFileName}`,
      size: fileBuffer.byteLength,
    };
  }

  async delete(filePathOrUrl: string): Promise<boolean> {
    try {
      const cleanPath = filePathOrUrl.replace(/^\/uploads\//, '').replace(/^https?:\/\/[^/]+\/uploads\//, '');
      const fullPath = path.join(this.uploadsDir, cleanPath);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      return true;
    } catch {
      return true;
    }
  }

  getPublicUrl(storagePath: string): string {
    return `/uploads/${storagePath.replace(/^\//, '')}`;
  }
}

/**
 * Supabase Storage: used when SUPABASE_SERVICE_ROLE_KEY is set. Files go to a public bucket
 * (SUPABASE_STORAGE_BUCKET, default "vyntra-catalog-media") and are served from its public URL.
 * The service key stays on the server; it is never logged or sent to the browser.
 */
export class SupabaseStorageProvider implements StorageProvider {
  name = 'supabase';
  private bucketName: string;
  private client: SupabaseClient;

  constructor(url: string, serviceKey: string, bucketName: string) {
    this.bucketName = bucketName;
    this.client = createSupabaseClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async upload(fileBuffer: Buffer | Uint8Array, options: StorageUploadOptions): Promise<StorageUploadResult> {
    const folder = (options.folder || 'media').replace(/[^a-z0-9-]/gi, '');
    const safeBase = options.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeBase}`;
    const { error } = await this.client.storage.from(this.bucketName).upload(storagePath, fileBuffer, {
      contentType: options.mimeType,
      upsert: false,
    });
    if (error) {
      throw new StorageError('The photo could not be uploaded. Please try again.');
    }
    return { url: this.getPublicUrl(storagePath), path: storagePath, size: fileBuffer.byteLength };
  }

  async delete(filePathOrUrl: string): Promise<boolean> {
    const marker = `/object/public/${this.bucketName}/`;
    const i = filePathOrUrl.indexOf(marker);
    const storagePath = i >= 0 ? filePathOrUrl.slice(i + marker.length) : filePathOrUrl.replace(/^\//, '');
    const { error } = await this.client.storage.from(this.bucketName).remove([storagePath]);
    return !error;
  }

  getPublicUrl(storagePath: string): string {
    return this.client.storage.from(this.bucketName).getPublicUrl(storagePath).data.publicUrl;
  }
}

/** An upload the user should hear about (shown as a 503 with this message). */
export class StorageError extends Error {
  statusCode = 503;
  constructor(message: string) {
    super(message);
    this.name = 'StorageError';
  }
}

let activeProvider: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (!activeProvider) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    activeProvider =
      url && serviceKey
        ? new SupabaseStorageProvider(url, serviceKey, process.env.SUPABASE_STORAGE_BUCKET || 'vyntra-catalog-media')
        : new LocalStorageProvider(); // local development: files go to public/uploads
  }
  return activeProvider;
}

export function setStorageProvider(provider: StorageProvider): void {
  activeProvider = provider;
}
