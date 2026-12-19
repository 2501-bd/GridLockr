import { vi } from 'vitest';

/** Replace global fetch with a router. handlers: { 'METHOD /path-prefix': (body, url) => ({status?, body}) | Error }.
 *  Returns the recorded call list. */
export function mockBackend(handlers, log = []) {
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    log.push({ method, url, body });
    const key = Object.keys(handlers).find((k) => { const [m, p] = k.split(' '); return m === method && url.startsWith(p); });
    if (!key) return { ok: false, status: 404, json: async () => ({ error: `no mock for ${method} ${url}` }) };
    const out = handlers[key](body, url, log);
    if (out instanceof Error) throw out;
    const status = out.status ?? 200;
    return { ok: status < 400, status, json: async () => out.body };
  });
  return log;
}

/** Fake navigator.geolocation. mode: {lat,lng} | {code:1|2|3} | 'missing' */
export function setGeo(mode) {
  if (mode === 'missing') { Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true }); return null; }
  const fn = vi.fn((ok, err) => ('code' in mode ? err({ code: mode.code }) : ok({ coords: { latitude: mode.lat, longitude: mode.lng, accuracy: 25 } })));
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: fn }, configurable: true });
  return fn;
}

export function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

// ---- fixtures shaped like the real /api/driver/plan response ----
export const zone = (id, name, lat, lng, extra = {}) => ({
  id, name, type: 'off_street_lot', location: { lat, lng }, capacity: { value: 30, source: 'simulated' },
  legality: { status: 'verified_allowed', evidence: 'DEMO' }, vehicleTypes: ['car', 'two_wheeler'],
  provenance: { capacity: 'simulated', occupancy: 'simulated' }, dataSource: 'manual demo seed', lastUpdated: '2026-12-18T00:00:00Z', ...extra
});
export const rec = (rank, z, extra = {}) => ({
  rank, zone: z, walkM: 240, score: 0.72, factors: { distance: 0.7, availability: 0.6, suitability: 1, reliability: 0.35 },
  estimatedFree: 12, pendingClaims: 0, explanation: ['240 m walk (approx.)'], labels: { isLive: false },
  walking: { distanceM: 240, method: 'estimate' },
  confidence: { reliability: 0.35, availabilityIsLive: false, availabilityBasis: 'simulated', dataSource: 'manual demo seed', lastUpdated: '2026-12-18T00:00:00Z', ageDays: 1 }, ...extra
});
export const ZA = zone('z-A', 'Demo: Lot A', 21.143, 79.087);
export const ZB = zone('z-B', 'Demo: Lane B', 21.1445, 79.0905);
export const ZC = zone('z-C', 'Demo: Lane C', 21.147, 79.0898);
export const DRIVING = { distanceM: 4200, durationS: 780, provider: 'OSRM (public demo server)', trafficAware: false, geometry: [] };
export const planBody = (over = {}) => ({
  meta: { status: 'DEMO_SEED', datasetId: 'demo' }, hasOrigin: true, arrivalBasis: 'now_plus_driving_eta', arrivalHour: 15,
  primary: rec(1, ZA, { driving: DRIVING }), alternatives: [rec(2, ZB), rec(3, ZC)], excluded: [], notice: 'x', weights: {}, ...over
});
export const claimBody = (zoneId = 'z-A', over = {}) => ({ note: 'n', claim: { id: 'c-1', zoneId, status: 'pending', ttlSeconds: 1065, expiresAt: new Date(Date.now() + 1065000).toISOString(), isReservation: false, ...over } });
