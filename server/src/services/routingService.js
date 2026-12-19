// Driving routes + ETA via OSRM (HTTP). Default = the PUBLIC DEMO server, which is for
// light demo use only: no SLA, no traffic data, rate-limited. Override with OSRM_BASE_URL
// (e.g. a self-hosted instance). Straight-line distance is NEVER returned as a driving distance:
// if routing fails we throw a RoutingError and callers must show "unavailable".
const DEFAULT_BASE = 'https://router.project-osrm.org';
export const PROVIDER = 'OSRM (public demo server)';

export class RoutingError extends Error {
  constructor(code, message) { super(message); this.name = 'RoutingError'; this.code = code; }
}

let fetchImpl = (...a) => fetch(...a);
const status = { lastOutcome: 'none', lastAt: null, lastError: null };
const cache = new Map();                       // tiny TTL cache so repeated identical lookups don't hammer the demo server
const CACHE_MS = 60_000;

/** Test hook: swap the network function. Pass nothing to restore real fetch. */
export function configureRouting({ fetchImpl: f } = {}) { fetchImpl = f || ((...a) => fetch(...a)); cache.clear(); }
export const getRoutingStatus = () => ({ provider: PROVIDER, ...status });
export const resetRoutingStatus = () => { status.lastOutcome = 'none'; status.lastAt = null; status.lastError = null; cache.clear(); };

const fail = (code, message) => { status.lastOutcome = 'error'; status.lastAt = new Date().toISOString(); status.lastError = `${code}: ${message}`; throw new RoutingError(code, message); };

/** @returns {{distanceM:number,durationS:number,geometry:[number,number][],provider:string,trafficAware:false}} geometry = [lat,lng] pairs */
export async function getDrivingRoute(from, to, { timeoutMs = 6000, baseUrl = process.env.OSRM_BASE_URL || DEFAULT_BASE } = {}) {
  const key = [from.lat, from.lng, to.lat, to.lng].map((n) => n.toFixed(5)).join(',');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.route;

  const url = `${baseUrl}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=simplified&geometries=geojson`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    return fail(e?.name === 'AbortError' ? 'timeout' : 'unreachable',
      e?.name === 'AbortError' ? `Routing service did not answer within ${timeoutMs / 1000}s` : 'Routing service could not be reached');
  } finally { clearTimeout(timer); }

  let body;
  try { body = await res.json(); } catch { body = null; }
  if (res.status === 429) return fail('rate_limited', 'Routing service is rate-limiting requests');
  if (!res.ok && !body) return fail('http_error', `Routing service error (${res.status})`);
  if (body?.code === 'NoRoute') return fail('no_route', 'No driving route found between these points');
  const r = body?.routes?.[0];
  if (!res.ok || body?.code !== 'Ok' || !r || !Number.isFinite(r.distance) || !Number.isFinite(r.duration)) {
    return fail('bad_response', 'Routing service returned an unusable answer');
  }
  const geometry = Array.isArray(r.geometry?.coordinates) ? r.geometry.coordinates.map(([lng, lat]) => [lat, lng]) : [];
  const route = { distanceM: Math.round(r.distance), durationS: Math.round(r.duration), geometry, provider: PROVIDER, trafficAware: false };
  status.lastOutcome = 'ok'; status.lastAt = new Date().toISOString(); status.lastError = null;
  cache.set(key, { at: Date.now(), route });
  return route;
}
