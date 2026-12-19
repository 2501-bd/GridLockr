// Destination search via OSM Nominatim (public instance). Usage-policy compliant by design:
// explicit submit only (no autocomplete), max 1 request/second server-wide, identifying User-Agent.
// Results are biased to the Nagpur area but not restricted to it.
export class GeocodeError extends Error {
  constructor(code, message) { super(message); this.name = 'GeocodeError'; this.code = code; }
}
let fetchImpl = (...a) => fetch(...a);
let lastCallAt = 0;
export function configureGeocode({ fetchImpl: f } = {}) { fetchImpl = f || ((...a) => fetch(...a)); lastCallAt = 0; }
const MIN_INTERVAL_MS = 1100;
const VIEWBOX = '78.95,21.30,79.25,20.95'; // lon1,lat1,lon2,lat2 - search bias around Nagpur (approximate)

export async function searchPlaces(q, { timeoutMs = 6000 } = {}) {
  const now = Date.now();
  if (now - lastCallAt < MIN_INTERVAL_MS) throw new GeocodeError('too_fast', 'Search is limited to one request per second - try again in a moment');
  lastCallAt = now;
  const contact = process.env.GEOCODE_CONTACT || 'set GEOCODE_CONTACT env var to your email';
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=in&viewbox=${VIEWBOX}&bounded=0&q=${encodeURIComponent(q)}`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(url, { signal: ctl.signal, headers: { 'User-Agent': `GridLockr-hackathon/0.1 (${contact})`, Accept: 'application/json' } });
  } catch (e) {
    throw new GeocodeError(e?.name === 'AbortError' ? 'timeout' : 'unreachable', 'Place search is unavailable right now');
  } finally { clearTimeout(timer); }
  if (!res.ok) throw new GeocodeError('http_error', `Place search error (${res.status})`);
  const body = await res.json().catch(() => null);
  if (!Array.isArray(body)) throw new GeocodeError('bad_response', 'Place search returned an unusable answer');
  return body.map((p) => ({ name: p.display_name, lat: Number(p.lat), lng: Number(p.lon) }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}
