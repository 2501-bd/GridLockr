import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { configureRouting, getDrivingRoute, getRoutingStatus, resetRoutingStatus, RoutingError } from '../src/services/routingService.js';
import { configureGeocode } from '../src/services/geocodeService.js';
import { createClaim, resetLedger, pendingCounts, ttlFromEta, MIN_TTL_MS, MAX_TTL_MS, DEFAULT_TTL_MS } from '../src/services/ledgerService.js';
import { localHour } from '../src/utils/time.js';

let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); }); }));
test.after(() => server.close());
test.beforeEach(() => { resetLedger(); resetRoutingStatus(); configureRouting({ fetchImpl: okFetch() }); configureGeocode({ fetchImpl: async () => ({ ok: true, json: async () => [] }) }); });
test.afterEach(() => configureRouting());

const origin = { lat: 21.15, lng: 79.09 }, dest = { lat: 21.1458, lng: 79.0882 };
const osrmOk = (distance = 2000, duration = 300) => ({ code: 'Ok', routes: [{ distance, duration, geometry: { coordinates: [[79.09, 21.15], [79.0882, 21.1458]] } }] });
const okFetch = (body = osrmOk()) => async () => ({ ok: true, status: 200, json: async () => body });
const http = (path, method = 'GET', body) => fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ s: r.status, b: await r.json() }));

// ---- routing service ----
test('routing: parses OSRM answer, swaps lng/lat, flags no traffic', async () => {
  const r = await getDrivingRoute(origin, dest);
  assert.equal(r.distanceM, 2000); assert.equal(r.durationS, 300); assert.equal(r.trafficAware, false);
  assert.deepEqual(r.geometry[0], [21.15, 79.09]);
  assert.equal(getRoutingStatus().lastOutcome, 'ok');
});
test('routing: OSRM request uses lng,lat order', async () => {
  let url; configureRouting({ fetchImpl: async (u) => { url = u; return { ok: true, status: 200, json: async () => osrmOk() }; } });
  await getDrivingRoute(origin, dest);
  assert.match(url, /driving\/79\.09,21\.15;79\.0882,21\.1458/);
});
const failCase = (name, impl, code) => test(`routing failure: ${name} -> ${code}`, async () => {
  configureRouting({ fetchImpl: impl });
  await assert.rejects(() => getDrivingRoute(origin, dest, { timeoutMs: 50 }), (e) => e instanceof RoutingError && e.code === code);
  assert.equal(getRoutingStatus().lastOutcome, 'error');
});
failCase('network down', async () => { throw new TypeError('fetch failed'); }, 'unreachable');
failCase('timeout', (_u, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' })))), 'timeout');
failCase('HTTP 429', async () => ({ ok: false, status: 429, json: async () => ({}) }), 'rate_limited');
failCase('NoRoute', async () => ({ ok: true, status: 200, json: async () => ({ code: 'NoRoute' }) }), 'no_route');
failCase('garbage body', async () => ({ ok: true, status: 200, json: async () => ({ code: 'Ok', routes: [{ distance: 'x' }] }) }), 'bad_response');
failCase('HTTP 500 non-JSON', async () => ({ ok: false, status: 500, json: async () => { throw new Error('not json'); } }), 'http_error');

test('POST /api/route: 400 on bad input, 502 on failure (not a fake route), 200 on success', async () => {
  assert.equal((await http('/api/route', 'POST', { from: { lat: 'a' }, to: dest })).s, 400);
  configureRouting({ fetchImpl: async () => { throw new TypeError('down'); } });
  const bad = await http('/api/route', 'POST', { from: origin, to: dest });
  assert.equal(bad.s, 502); assert.equal(bad.b.code, 'unreachable'); assert.equal(bad.b.route, undefined);
  configureRouting({ fetchImpl: okFetch() });
  assert.equal((await http('/api/route', 'POST', { from: origin, to: dest })).s, 200);
});

// ---- geocode ----
test('GET /api/geocode: validation, mapped results, rate limit, upstream failure', async () => {
  assert.equal((await http('/api/geocode?q=ab')).s, 400);
  configureGeocode({ fetchImpl: async () => ({ ok: true, json: async () => [{ display_name: 'Sitabuldi, Nagpur', lat: '21.14', lon: '79.08' }, { display_name: 'bad', lat: 'x', lon: 'y' }] }) });
  const ok = await http('/api/geocode?q=sitabuldi');
  assert.equal(ok.s, 200); assert.deepEqual(ok.b.results, [{ name: 'Sitabuldi, Nagpur', lat: 21.14, lng: 79.08 }]);
  assert.equal((await http('/api/geocode?q=sitabuldi')).s, 429);   // second call inside 1.1 s
  configureGeocode({ fetchImpl: async () => { throw new TypeError('down'); } });
  assert.equal((await http('/api/geocode?q=sitabuldi')).s, 502);
});

// ---- driver plan ----
test('plan with location: one primary, driving route is to the ZONE not the destination', async () => {
  const urls = []; configureRouting({ fetchImpl: async (u) => { urls.push(u); return { ok: true, status: 200, json: async () => osrmOk(3000 + urls.length, 420) }; } });
  const { s, b } = await http('/api/driver/plan', 'POST', { destination: dest, origin });
  assert.equal(s, 200); assert.ok(b.primary);
  assert.equal(b.arrivalBasis, 'now_plus_driving_eta');
  assert.equal(b.primary.driving.durationS, 420);
  const z = b.primary.zone.location;
  assert.match(urls[1], new RegExp(`${z.lng},${z.lat}$|${z.lng},${z.lat}\\?`));        // 2nd call ends at the zone
  assert.equal(b.primary.walking.distanceM, b.primary.walkM);
  assert.match(b.primary.walking.method, /not a routed/);
  assert.equal(b.primary.confidence.availabilityIsLive, false);
  assert.ok(Array.isArray(b.alternatives) && b.alternatives.length <= 2);
  assert.deepEqual(pendingCounts(), {});                                                // viewing != claiming
});
test('plan never recommends prohibited/unverified zones', async () => {
  const { b } = await http('/api/driver/plan', 'POST', { destination: dest, origin });
  for (const r of [b.primary, ...b.alternatives]) assert.equal(r.zone.legality.status, 'verified_allowed');
});
test('plan matches the existing engine for the same inputs (engine preserved)', async () => {
  const { recommend } = await import('../src/services/recommendationService.js');
  const { b } = await http('/api/driver/plan', 'POST', { destination: dest });
  const direct = recommend({ lat: dest.lat, lng: dest.lng, vehicleType: 'car', arrivalHour: b.arrivalHour, radiusM: 800, limit: 3 });
  assert.equal(b.primary.zone.id, direct.recommendations[0].zone.id);
  assert.equal(b.primary.score, direct.recommendations[0].score);
});
test('plan without location still works, with no driving data and no invented ETA', async () => {
  const { s, b } = await http('/api/driver/plan', 'POST', { destination: dest });
  assert.equal(s, 200); assert.equal(b.hasOrigin, false); assert.equal(b.arrivalBasis, 'assumed_now_no_location');
  assert.equal(b.primary.driving, undefined); assert.equal(b.primary.drivingError, undefined);
});
test('plan with routing down: recommendation still returned, error reported, no fake ETA', async () => {
  configureRouting({ fetchImpl: async () => { throw new TypeError('down'); } });
  const { s, b } = await http('/api/driver/plan', 'POST', { destination: dest, origin });
  assert.equal(s, 200); assert.ok(b.primary);
  assert.equal(b.arrivalBasis, 'assumed_now_routing_failed');
  assert.equal(b.primary.driving, undefined); assert.equal(b.primary.drivingError.code, 'unreachable');
  assert.equal(b.destinationTripError.code, 'unreachable');
});
test('plan far from any zone: primary is null with a notice', async () => {
  const { s, b } = await http('/api/driver/plan', 'POST', { destination: { lat: 19.07, lng: 72.87 } });
  assert.equal(s, 200); assert.equal(b.primary, null); assert.match(b.notice, /No verified legal zones/);
});
test('plan validation', async () => {
  assert.equal((await http('/api/driver/plan', 'POST', {})).s, 400);
  assert.equal((await http('/api/driver/plan', 'POST', { destination: dest, origin: { lat: 999, lng: 0 } })).s, 400);
  assert.equal((await http('/api/driver/plan', 'POST', { destination: dest, vehicleType: 'truck' })).s, 400);
});

// ---- claims: ETA expiry, lookup ----
test('ttlFromEta: ETA*1.25 + 5 min, clamped 5-60 min', () => {
  assert.equal(ttlFromEta(0), MIN_TTL_MS);
  assert.equal(ttlFromEta(600), 600_000 * 1.25 + 300_000);
  assert.equal(ttlFromEta(86400), MAX_TTL_MS);
});
test('POST /api/claims with etaSeconds sets ETA-based expiry; without it uses default; explicit ttl wins', async () => {
  const a = await http('/api/claims', 'POST', { zoneId: 'z-02', clientId: 'eta-1', etaSeconds: 600 });
  assert.equal(a.s, 201); assert.equal(a.b.ttlBasis, 'eta_plus_buffer'); assert.equal(a.b.claim.ttlSeconds, 1050);
  const b = await http('/api/claims', 'POST', { zoneId: 'z-02', clientId: 'eta-2' });
  assert.equal(b.b.ttlBasis, 'default'); assert.equal(b.b.claim.ttlSeconds, DEFAULT_TTL_MS / 1000);
  const c = await http('/api/claims', 'POST', { zoneId: 'z-02', clientId: 'eta-3', etaSeconds: 600, ttlSeconds: 60 });
  assert.equal(c.b.ttlBasis, 'explicit'); assert.equal(c.b.claim.ttlSeconds, 60);
  assert.equal((await http('/api/claims', 'POST', { zoneId: 'z-02', clientId: 'x', etaSeconds: -5 })).s, 400);
  assert.equal((await http('/api/claims', 'POST', { zoneId: 'z-02', clientId: 'x', etaSeconds: 'soon' })).s, 400);
});
test('ETA-based claim expires exactly at ETA-based TTL (ledger)', () => {
  const T0 = 5_000_000, ttl = ttlFromEta(300);
  createClaim({ zoneId: 'z-02', clientId: 'a', ttlMs: ttl, now: T0 });
  assert.deepEqual(pendingCounts(T0 + ttl - 1), { 'z-02': 1 });
  assert.deepEqual(pendingCounts(T0 + ttl), {});
});
test('GET /api/claims/:id returns status incl. expired; 404 unknown', async () => {
  const a = await http('/api/claims', 'POST', { zoneId: 'z-02', clientId: 'g-1', ttlSeconds: 10 });
  assert.equal((await http(`/api/claims/${a.b.claim.id}`)).b.claim.status, 'pending');
  assert.equal((await http('/api/claims/nope')).s, 404);
});

// ---- status + time ----
test('GET /api/status reports only real state', async () => {
  await http('/api/claims', 'POST', { zoneId: 'z-02', clientId: 's-1' });
  const { b } = await http('/api/status');
  assert.equal(b.claims.totalPending, 1); assert.deepEqual(b.claims.pendingByZone, { 'z-02': 1 });
  assert.equal(b.routing.lastOutcome, 'none'); assert.equal(b.dataset.status, 'DEMO_SEED');
});
test('localHour uses the named time zone, not the server zone', () => {
  const d = new Date('2026-12-19T12:00:00Z');
  assert.equal(localHour(d, 'Asia/Kolkata'), 17); assert.equal(localHour(d, 'UTC'), 12);
});
