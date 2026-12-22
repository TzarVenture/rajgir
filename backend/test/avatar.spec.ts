import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { AvatarService, MAX_AVATAR_BYTES } from '../src/modules/users/avatar.service';
import { detectImage } from '../src/modules/storage/image-type';
import { publicFileUrl } from '../src/modules/storage/public-url';
import { StorageService, type ObjectStore } from '../src/modules/storage/storage.service';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(16)]);

const setup = (configured = true) => {
  process.env.R2_PUBLIC_BASE_URL = 'https://cdn.example.test/';
  process.env.R2_PUBLIC_BUCKET = 'test-public';
  const users = new Map<string, { avatarKey: string | null }>([['u1', { avatarKey: null }]]);
  const prisma = {
    user: {
      findUnique: async ({ where }: any) => (users.has(where.id) ? { ...users.get(where.id)! } : null), // a copy, like a real database read
      update: async ({ where, data }: any) => Object.assign(users.get(where.id)!, data),
    },
  } as unknown as PrismaService;
  const files = new Map<string, { bucket: string; type: string; cache?: string }>();
  const store: ObjectStore = {
    put: async (bucket, key, _body, type, cache) => void files.set(key, { bucket, type, cache }),
    remove: async (_bucket, key) => void files.delete(key),
  };
  const storage = new StorageService();
  storage.useStore(configured ? store : null);
  return { service: new AvatarService(prisma, storage), users, files };
};

describe('profile photo', () => {
  it('knows images by their bytes, not their names', () => {
    assert.equal(detectImage(JPEG)?.ext, 'jpg');
    assert.equal(detectImage(PNG)?.ext, 'png');
    assert.equal(detectImage(WEBP)?.ext, 'webp');
    assert.equal(detectImage(Buffer.from('MZ\x90\x00 this is an exe renamed to photo.jpg')), null);
    assert.equal(detectImage(Buffer.alloc(0)), null);
  });

  it('builds the public address from one setting, and is null without a photo or a setting', () => {
    process.env.R2_PUBLIC_BASE_URL = 'https://cdn.example.test/';
    assert.equal(publicFileUrl('avatars/u/a.jpg'), 'https://cdn.example.test/avatars/u/a.jpg');
    assert.equal(publicFileUrl(null), null);
    assert.equal(publicFileUrl(undefined), null);
    process.env.R2_PUBLIC_BASE_URL = '';
    assert.equal(publicFileUrl('avatars/u/a.jpg'), null);
  });

  it('saves a photo under a random key in the public bucket, cached for good', async () => {
    const { service, users, files } = setup();
    const res = await service.set('u1', { buffer: PNG });
    const key = users.get('u1')!.avatarKey!;
    assert.match(key, /^avatars\/u1\/[0-9a-f-]{36}\.png$/);
    assert.equal(res.avatarUrl, `https://cdn.example.test/${key}`);
    assert.deepEqual(files.get(key), { bucket: 'test-public', type: 'image/png', cache: 'public, max-age=31536000, immutable' });
  });

  it('replacing the photo deletes the old file; removing clears the key and the file', async () => {
    const { service, users, files } = setup();
    await service.set('u1', { buffer: JPEG });
    const first = users.get('u1')!.avatarKey!;
    await service.set('u1', { buffer: WEBP });
    const second = users.get('u1')!.avatarKey!;
    assert.notEqual(first, second);
    assert.deepEqual([...files.keys()], [second]);

    assert.deepEqual(await service.remove('u1'), { avatarUrl: null });
    assert.equal(users.get('u1')!.avatarKey, null);
    assert.equal(files.size, 0);
    await service.remove('u1'); // nothing to remove: fine
  });

  it('rejects empty, oversized and non-image files, and says so when storage is not set up', async () => {
    const { service, users, files } = setup();
    await assert.rejects(service.set('u1', undefined), BadRequestException);
    await assert.rejects(service.set('u1', { buffer: Buffer.alloc(0) }), BadRequestException);
    await assert.rejects(service.set('u1', { buffer: Buffer.concat([JPEG, Buffer.alloc(MAX_AVATAR_BYTES)]) }), BadRequestException);
    await assert.rejects(service.set('u1', { buffer: Buffer.from('<svg onload=alert(1)></svg>') }), BadRequestException);
    await assert.rejects(service.set('u1', { buffer: Buffer.from('MZ\x90\x00 renamed.exe') }), BadRequestException);
    assert.equal(users.get('u1')!.avatarKey, null);
    assert.equal(files.size, 0);

    const off = setup(false);
    await assert.rejects(off.service.set('u1', { buffer: JPEG }), ServiceUnavailableException);
  });
});

describe('photo in lists (identityOf)', () => {
  const person = { firstName: 'Sam', lastName: 'Runner', email: 's@example.test', phone: '9876543210' };

  it('adds the photo address next to the identity when there is a key and a base URL', async () => {
    const { identityOf } = await import('../src/modules/users/users.service');
    process.env.R2_PUBLIC_BASE_URL = 'https://cdn.example.test/';
    assert.equal(identityOf({ ...person, avatarKey: 'avatars/u1/a.jpg' }).avatarUrl, 'https://cdn.example.test/avatars/u1/a.jpg');
  });

  it('is null with no key, no key column in the query, or no base URL (the screen then shows initials)', async () => {
    const { identityOf } = await import('../src/modules/users/users.service');
    process.env.R2_PUBLIC_BASE_URL = 'https://cdn.example.test/';
    assert.equal(identityOf({ ...person, avatarKey: null }).avatarUrl, null);
    assert.equal(identityOf(person).avatarUrl, null);
    delete process.env.R2_PUBLIC_BASE_URL;
    assert.equal(identityOf({ ...person, avatarKey: 'avatars/u1/a.jpg' }).avatarUrl, null);
  });
});
