import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, Logger } from '@nestjs/common';

export type Visibility = 'public' | 'private';

/** Narrow view of the S3 client so tests can swap in a fake. */
export interface ObjectStore {
  put(bucket: string, key: string, body: Buffer, contentType: string, cacheControl?: string): Promise<void>;
  remove(bucket: string, key: string): Promise<void>;
  /** Optional so simple test fakes need not implement it. */
  get?(bucket: string, key: string): Promise<{ body: Buffer; contentType?: string } | null>;
  sign?(bucket: string, key: string, seconds: number): Promise<string>;
}

class R2Store implements ObjectStore {
  private readonly client: S3Client;
  constructor(accountId: string, accessKeyId: string, secretAccessKey: string) {
    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  async put(bucket: string, key: string, body: Buffer, contentType: string, cacheControl?: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, ContentLength: body.length, CacheControl: cacheControl }));
  }
  async remove(bucket: string, key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); // deleting a missing key is not an error in S3/R2
  }
  async get(bucket: string, key: string): Promise<{ body: Buffer; contentType?: string } | null> {
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      return { body: Buffer.from(bytes), contentType: res.ContentType };
    } catch (e) {
      if ((e as { name?: string }).name === 'NoSuchKey') return null;
      throw e;
    }
  }
  async sign(bucket: string, key: string, seconds: number): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: seconds });
  }
}

/**
 * Cloudflare R2 file storage (S3 API). Public files (profile photos, banners) live in R2_PUBLIC_BUCKET and are
 * served from R2_PUBLIC_BASE_URL; private files (documents, later) in R2_PRIVATE_BUCKET.
 * Without the R2_* settings the app still starts: `configured` is false and uploads answer "not set up".
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private store: ObjectStore | null = null;

  constructor() {
    const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
    if (R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && this.bucket('public') && (process.env.R2_PUBLIC_BASE_URL ?? '').trim()) {
      this.store = new R2Store(R2_ACCOUNT_ID.trim(), R2_ACCESS_KEY_ID.trim(), R2_SECRET_ACCESS_KEY.trim());
      this.logger.log(`Cloudflare R2 storage ready (public bucket ${this.bucket('public')})`);
    } else {
      this.logger.warn('R2 storage is not configured (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BUCKET, R2_PUBLIC_BASE_URL): uploads are disabled and profile photos will not show (people appear with their initials).');
    }
  }

  /** For tests. */
  useStore(store: ObjectStore | null): void {
    this.store = store;
  }

  get configured(): boolean {
    return this.store !== null;
  }

  /** Private documents (e.g. vendor FSSAI certificates) also need R2_PRIVATE_BUCKET. */
  get privateConfigured(): boolean {
    return this.store !== null && this.bucket('private') !== '';
  }

  /** Reads a stored file (null when missing). Used to stream private documents to staff. */
  async get(vis: Visibility, key: string): Promise<{ body: Buffer; contentType?: string } | null> {
    if (!this.store?.get) throw new Error('R2 storage is not configured');
    return this.store.get(this.bucket(vis), key);
  }

  /** A link that reads one private file for a short time, straight from storage (so videos can be streamed and skipped through). */
  async signedUrl(key: string, seconds: number): Promise<string> {
    if (!this.store?.sign || !this.privateConfigured) throw new Error('Private R2 storage is not configured');
    return this.store.sign(this.bucket('private'), key, seconds);
  }

  private bucket(vis: Visibility): string {
    return ((vis === 'public' ? process.env.R2_PUBLIC_BUCKET : process.env.R2_PRIVATE_BUCKET) ?? '').trim();
  }

  async put(vis: Visibility, key: string, body: Buffer, contentType: string): Promise<void> {
    if (!this.store) throw new Error('R2 storage is not configured');
    // Keys are random and never reused, so public files can be cached for good.
    await this.store.put(this.bucket(vis), key, body, contentType, vis === 'public' ? 'public, max-age=31536000, immutable' : undefined);
  }

  /** Best effort: a failed delete only leaves an unused file behind, it must never fail the request. */
  async delete(vis: Visibility, key: string): Promise<void> {
    if (!this.store) return;
    try {
      await this.store.remove(this.bucket(vis), key);
    } catch (e) {
      this.logger.warn(`Could not delete ${key}: ${(e as Error).message}`);
    }
  }
}
