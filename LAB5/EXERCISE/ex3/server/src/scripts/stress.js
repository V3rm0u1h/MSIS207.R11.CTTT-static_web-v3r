// Concurrency stress test against a running API (npm run dev:memory / npm start).
// Fires N simultaneous PATCH requests at one reel and checks that every
// increment landed exactly once. Usage: npm run stress -- [N] [reelId]
// Start the API with RATE_LIMIT_DISABLED=true (non-production only), otherwise
// the endorse limit (30/min per IP) answers 429 after the first 30 requests.
const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}`;
const N = Number.parseInt(process.argv[2], 10) || 500;
const ID = process.argv[3] || 'demo-4';

const endorse = (id) => fetch(`${BASE}/api/v2/reels/${encodeURIComponent(id)}/endorse`, { method: 'PATCH' });
const countOf = async (id) => {
  const reels = await (await fetch(`${BASE}/api/v2/reels`)).json();
  return reels.find((r) => r.clip_id === id)?.endorsements;
};

(async () => {
  const before = await countOf(ID);
  if (typeof before !== 'number') throw new Error(`Reel ${ID} not found at ${BASE}`);

  const t0 = performance.now();
  const responses = await Promise.all(Array.from({ length: N }, () => endorse(ID)));
  const ms = Math.round(performance.now() - t0);
  const bodies = await Promise.all(responses.map((r) => r.json()));

  const ok = responses.filter((r) => r.status === 200).length;
  const seen = bodies.map((b) => b.endorsements).sort((a, b) => a - b);
  const distinct = new Set(seen).size;
  const expected = Array.from({ length: N }, (_, i) => before + i + 1);
  const contiguous = seen.every((v, i) => v === expected[i]);
  const after = await countOf(ID);

  const missing = await endorse('does-not-exist');
  const missingBody = await missing.json();

  const checks = {
    [`all ${N} requests returned 200`]: ok === N,
    'each response saw a distinct count': distinct === N,
    [`counts are exactly ${before + 1}..${before + N}`]: contiguous,
    [`final count = ${before} + ${N}`]: after === before + N,
    'missing reel returns 404 { error: "Reel not found" }':
      missing.status === 404 && missingBody.error === 'Reel not found',
  };

  console.log(`Stress: ${N} concurrent PATCH /api/v2/reels/${ID}/endorse in ${ms} ms`);
  console.log(`before=${before} after=${after} lost=${before + N - after}`);
  for (const [name, pass] of Object.entries(checks)) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
  if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
})().catch((err) => {
  console.error('Stress test failed:', err.message);
  process.exitCode = 1;
});
