// High-volume functional tests: rate limits are covered in rateLimit.test.js.
process.env.RATE_LIMIT_DISABLED = 'true';
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const Reel = require('../src/models/Reel');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedReels } = require('../src/scripts/seedReels');

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri('reels_test'));
});

afterAll(async () => {
  await disconnectDB();
  await mongod.stop();
});

beforeEach(async () => {
  await Reel.deleteMany({});
  await seedReels();
});

describe('Reel schema', () => {
  test('endorsements is a Number defaulting to 0 with min 0', async () => {
    const path = Reel.schema.path('endorsements');
    expect(path.instance).toBe('Number');
    expect(path.defaultValue).toBe(0);
    expect(path.options.min).toBe(0);
    const reel = await Reel.create({ _id: 'fresh', title: 'Fresh' });
    expect(reel.endorsements).toBe(0);
  });

  test('negative endorsements fail validation', async () => {
    await expect(Reel.create({ _id: 'neg', title: 'Neg', endorsements: -1 })).rejects.toThrow(
      mongoose.Error.ValidationError
    );
  });

  test('seeding is idempotent and keeps existing counts', async () => {
    await Reel.updateOne({ _id: 'demo-1' }, { $inc: { endorsements: 5 } });
    await seedReels();
    expect(await Reel.countDocuments()).toBe(4);
    expect((await Reel.findById('demo-1')).endorsements).toBe(5);
  });
});

describe('GET /api/v2/reels', () => {
  test('lists every reel with clip_id and its current count', async () => {
    await Reel.updateOne({ _id: 'demo-2' }, { $inc: { endorsements: 3 } });
    const res = await request(app).get('/api/v2/reels');
    expect(res.status).toBe(200);
    expect(res.body.map((r) => r.clip_id)).toEqual(['demo-1', 'demo-2', 'demo-3', 'demo-4']);
    expect(res.body[1].endorsements).toBe(3);
  });

  test('a failing query reaches the error middleware via Express 5 async handling', async () => {
    const spy = jest.spyOn(Reel, 'find').mockImplementationOnce(() => ({
      sort: () => Promise.reject(new Error('db down')),
    }));
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).get('/api/v2/reels');
    expect(res.status).toBe(500);
    spy.mockRestore();
    quiet.mockRestore();
  });
});

describe('PATCH /api/v2/reels/:id/endorse', () => {
  test('increments by 1 and returns the updated document', async () => {
    const res = await request(app).patch('/api/v2/reels/demo-1/endorse');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body).toMatchObject({ _id: 'demo-1', clip_id: 'demo-1', endorsements: 1 });

    const again = await request(app).patch('/api/v2/reels/demo-1/endorse');
    expect(again.body.endorsements).toBe(2);
  });

  test('uses findByIdAndUpdate with $inc and { new, runValidators }', async () => {
    const spy = jest.spyOn(Reel, 'findByIdAndUpdate');
    await request(app).patch('/api/v2/reels/demo-2/endorse');
    expect(spy).toHaveBeenCalledWith(
      'demo-2',
      { $inc: { endorsements: 1 } },
      { new: true, runValidators: true }
    );
    spy.mockRestore();
  });

  test('returns 404 for a reel that does not exist', async () => {
    const res = await request(app).patch('/api/v2/reels/missing-reel/endorse');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Reel not found' });
  });

  test('other methods on the endpoint are not routed', async () => {
    const res = await request(app).post('/api/v2/reels/demo-1/endorse');
    expect(res.status).toBe(404);
    expect((await Reel.findById('demo-1')).endorsements).toBe(0);
  });

  test('database errors reach the centralized error middleware (500, no crash)', async () => {
    const spy = jest.spyOn(Reel, 'findByIdAndUpdate').mockRejectedValueOnce(new Error('db down'));
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).patch('/api/v2/reels/demo-1/endorse');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Internal Server Error');
    spy.mockRestore();
    quiet.mockRestore();

    const health = await request(app).get('/api/v2/health');
    expect(health.body).toEqual({ status: 'ok', db: 'connected' });
  });

  test('200 concurrent endorsements are all counted (no lost updates)', async () => {
    const N = 200;
    const responses = await Promise.all(
      Array.from({ length: N }, () => request(app).patch('/api/v2/reels/demo-3/endorse'))
    );
    expect(responses.every((r) => r.status === 200)).toBe(true);

    const counts = responses.map((r) => r.body.endorsements).sort((a, b) => a - b);
    // Every response saw a distinct post-increment value 1..N.
    expect(counts).toEqual(Array.from({ length: N }, (_, i) => i + 1));
    expect((await Reel.findById('demo-3')).endorsements).toBe(N);
    // Concurrency on one reel never leaks into another.
    expect((await Reel.findById('demo-4')).endorsements).toBe(0);
  });
});
