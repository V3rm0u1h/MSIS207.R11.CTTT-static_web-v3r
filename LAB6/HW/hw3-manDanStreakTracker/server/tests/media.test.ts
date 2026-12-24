import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostSchema } from '../../src/types/post';
import { createStorage, type MediaStorage } from '../config/storage';
import { createLocalObjectStore } from '../dev/localObjectStore';
import { MAX_MEDIA_BYTES, sniffImageType } from '../lib/mediaPolicy';
import { Post } from '../models/Post';
import { createMediaRouter } from '../routes/media';
import { createVerifyFirebaseToken } from '../middleware/auth';
import { bearer, fakeVerifier, startMongo, testApp } from './helpers';

const credentials = { accessKeyId: 'test-access', secretAccessKey: 'test-secret' };
const store = createLocalObjectStore({ port: 0, bucket: 'bucket', credentials });
let storage: MediaStorage;
let stopMongo: () => Promise<void>;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(50)]);
const HTML = Buffer.from('<html><script>alert(1)</script></html>');

beforeAll(async () => {
  const { port } = await store.listen();
  storage = createStorage({
    R2_ENDPOINT: `http://127.0.0.1:${port}`,
    R2_BUCKET: 'bucket',
    R2_ACCESS_KEY_ID: credentials.accessKeyId,
    R2_SECRET_ACCESS_KEY: credentials.secretAccessKey,
    CDN_BASE_URL: `http://127.0.0.1:${port}/bucket`,
  }) as MediaStorage;
  stopMongo = await startMongo();
  await mongoose.connection.syncIndexes();
});
afterAll(async () => {
  await store.close();
  await stopMongo();
});
beforeEach(async () => {
  store.objects.clear();
  await Post.deleteMany({});
});

function app() {
  const verifyFirebaseToken = createVerifyFirebaseToken(async () => fakeVerifier);
  return testApp({
    verifyFirebaseToken,
    cdnBaseUrl: storage.cdnBaseUrl,
    mediaRouter: createMediaRouter({ verifyFirebaseToken, storage }),
    verifyMedia: (key) => storage.verify(key),
  });
}

const put = (url: string, body: Buffer, type: string, length = body.length) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': type, 'Content-Length': String(length) }, body: new Uint8Array(body) });

describe('POST /api/v2/media/sign', () => {
  it('returns a 120 s presigned PUT and a CDN publicUrl under evidence/<uid>/<ms>.<ext>', async () => {
    const res = await request(app().app).post('/api/v2/media/sign').set(bearer('fan-token')).send({ mimeType: 'image/png', size: PNG.length }).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.expiresIn).toBe(120);
    expect(res.body.publicUrl).toMatch(new RegExp(`^${storage.cdnBaseUrl}/evidence/fan1/\\d{13}\\.png$`));
    const url = new URL(String(res.body.uploadUrl));
    expect(url.searchParams.get('X-Amz-Expires')).toBe('120');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(res.body.uploadUrl).not.toContain(credentials.secretAccessKey);
  });

  it('401 without a verified token', async () => {
    await request(app().app).post('/api/v2/media/sign').send({ mimeType: 'image/png', size: 10 }).expect(401);
    await request(app().app).post('/api/v2/media/sign').set(bearer('forged')).send({ mimeType: 'image/png', size: 10 }).expect(401);
  });

  it('400 (not 500) for a bad MIME type, oversize, empty, non-integer or extra fields', async () => {
    const sign = (body: object) => request(app().app).post('/api/v2/media/sign').set(bearer('fan-token')).send(body);
    for (const body of [
      { mimeType: 'image/gif', size: 10 },
      { mimeType: 'text/html', size: 10 },
      { mimeType: 'image/png', size: MAX_MEDIA_BYTES + 1 },
      { mimeType: 'image/png', size: 0 },
      { mimeType: 'image/png', size: 1.5 },
      { mimeType: 'image/png', size: 10, key: 'evidence/rival9/x.png' },
      {},
    ]) {
      const res = await sign(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });
});

describe('presigned PUT is binding', () => {
  async function sign(mimeType: string, size: number): Promise<{ uploadUrl: string; publicUrl: string }> {
    const res = await request(app().app).post('/api/v2/media/sign').set(bearer('fan-token')).send({ mimeType, size }).expect(200);
    return res.body as { uploadUrl: string; publicUrl: string };
  }

  it('accepts exactly the signed type and size', async () => {
    const { uploadUrl } = await sign('image/png', PNG.length);
    expect((await put(uploadUrl, PNG, 'image/png')).status).toBe(200);
    expect(store.stats.puts).toBeGreaterThan(0);
  });

  it('refuses a bigger body (5 MB limit cannot be bypassed), another type, or a tampered key', async () => {
    const { uploadUrl } = await sign('image/png', PNG.length);
    const bigger = Buffer.concat([PNG, Buffer.alloc(1024)]);
    expect((await put(uploadUrl, bigger, 'image/png')).status).toBe(403);
    expect((await put(uploadUrl, PNG, 'image/jpeg')).status).toBe(403);
    expect((await put(uploadUrl.replace('/evidence/fan1/', '/evidence/rival9/'), PNG, 'image/png')).status).toBe(403);
    expect(store.objects.size).toBe(0);
  });
});

describe('sign -> PUT -> POST /api/v2/posts', () => {
  it('stores only the CDN pointer + verified authorUid; the API never receives the bytes', async () => {
    const { app: server, events } = app();
    const signed = (await request(server).post('/api/v2/media/sign').set(bearer('fan-token')).send({ mimeType: 'image/jpeg', size: JPEG.length }).expect(200)).body as {
      uploadUrl: string;
      publicUrl: string;
    };
    expect((await put(signed.uploadUrl, JPEG, 'image/jpeg')).status).toBe(200);
    const res = await request(server).post('/api/v2/posts').set(bearer('fan-token')).send({ caption: 'Bus parked, still lost', mediaUrl: signed.publicUrl }).expect(201);
    expect(PostSchema.parse(res.body)).toMatchObject({ authorUid: 'fan1', mediaUrl: signed.publicUrl });
    const stored = await Post.findById(res.body._id).lean();
    expect(Object.keys(stored ?? {}).sort()).toEqual(['__v', '_id', 'authorUid', 'caption', 'createdAt', 'mediaUrl', 'updatedAt', 'username']);
    expect(events).toHaveLength(1);
    expect((await fetch(signed.publicUrl)).headers.get('content-type')).toBe('image/jpeg');
  });

  it('rejects a post whose object was never uploaded', async () => {
    const { app: server } = app();
    const signed = (await request(server).post('/api/v2/media/sign').set(bearer('fan-token')).send({ mimeType: 'image/png', size: 10 }).expect(200)).body as { publicUrl: string };
    await request(server).post('/api/v2/posts').set(bearer('fan-token')).send({ caption: 'x', mediaUrl: signed.publicUrl }).expect(400);
  });

  it('rejects and deletes an upload whose bytes are not the declared image (HTML as image/png)', async () => {
    const { app: server } = app();
    const signed = (await request(server).post('/api/v2/media/sign').set(bearer('fan-token')).send({ mimeType: 'image/png', size: HTML.length }).expect(200)).body as {
      uploadUrl: string;
      publicUrl: string;
    };
    expect((await put(signed.uploadUrl, HTML, 'image/png')).status).toBe(200);
    await request(server).post('/api/v2/posts').set(bearer('fan-token')).send({ caption: 'x', mediaUrl: signed.publicUrl }).expect(400);
    expect(store.objects.size).toBe(0);
    expect(await Post.countDocuments()).toBe(0);
  });

  it("cannot post another fan's upload", async () => {
    const { app: server } = app();
    const signed = (await request(server).post('/api/v2/media/sign').set(bearer('rival-token')).send({ mimeType: 'image/png', size: PNG.length }).expect(200)).body as {
      uploadUrl: string;
      publicUrl: string;
    };
    await put(signed.uploadUrl, PNG, 'image/png');
    await request(server).post('/api/v2/posts').set(bearer('fan-token')).send({ caption: 'x', mediaUrl: signed.publicUrl }).expect(400);
  });
});

describe('sniffImageType', () => {
  it('recognises JPEG, PNG and WebP by magic bytes only', () => {
    expect(sniffImageType(JPEG)).toBe('image/jpeg');
    expect(sniffImageType(PNG)).toBe('image/png');
    expect(sniffImageType(WEBP)).toBe('image/webp');
    expect(sniffImageType(HTML)).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});
