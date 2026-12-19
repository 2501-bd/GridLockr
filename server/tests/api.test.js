import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';

let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); }); }));
test.after(() => server.close());
const post = (b) => fetch(`${base}/api/parking/recommend`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const dest = { lat: 21.1458, lng: 79.0882 };

test('health', async () => assert.equal((await fetch(`${base}/api/health`)).status, 200));
test('GET /api/parking lists all zones', async () => {
  const b = await (await fetch(`${base}/api/parking`)).json();
  assert.equal(b.count, 18);
});
test('recommend never returns prohibited or unverified zones', async () => {
  for (const vehicleType of ['car', 'two_wheeler']) for (let h = 0; h < 24; h++) {
    const { body } = await post({ ...dest, vehicleType, arrivalHour: h, radiusM: 2000, limit: 10 });
    for (const r of body.recommendations) assert.equal(r.zone.legality.status, 'verified_allowed');
    assert.ok(!body.recommendations.some((r) => ['z-05', 'z-06'].includes(r.zone.id)));
  }
});
test('vehicle filter: car never gets two-wheeler-only zone', async () => {
  const { body } = await post({ ...dest, vehicleType: 'car', radiusM: 2000, limit: 10 });
  assert.ok(!body.recommendations.some((r) => r.zone.id === 'z-07'));
});
test('ranking is deterministic and sorted', async () => {
  const a = await post({ ...dest, arrivalHour: 18, limit: 5 }), b = await post({ ...dest, arrivalHour: 18, limit: 5 });
  assert.deepEqual(a.body.recommendations, b.body.recommendations);
  const s = a.body.recommendations.map((r) => r.score);
  assert.deepEqual(s, [...s].sort((x, y) => y - x));
});
test('validation errors return 400', async () => {
  assert.equal((await post({ lat: 'x' })).status, 400);
  assert.equal((await post({ ...dest, vehicleType: 'truck' })).status, 400);
});

test('claims API: create, duplicate, bad zone, prohibited zone, cancel', async () => {
  const j = (path, body) => fetch(`${base}/api/claims${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }).then(async (r) => ({ s: r.status, b: await r.json() }));
  const a = await j('', { zoneId: 'z-02', clientId: 'api-test' });
  assert.equal(a.s, 201); assert.equal(a.b.claim.isReservation, false);
  assert.equal((await j('', { zoneId: 'z-02', clientId: 'api-test' })).s, 200);   // duplicate
  assert.equal((await j('', { zoneId: 'nope', clientId: 'x' })).s, 404);
  assert.equal((await j('', { zoneId: 'z-06', clientId: 'x' })).s, 409);          // prohibited
  assert.equal((await j('', { zoneId: 'z-02' })).s, 400);                          // no clientId
  assert.equal((await j(`/${a.b.claim.id}/cancel`)).s, 200);
  assert.equal((await j(`/${a.b.claim.id}/cancel`)).s, 409);
});