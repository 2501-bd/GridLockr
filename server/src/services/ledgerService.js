// Pending-arrivals ledger (in memory). Tracks SIMULATED SOFT CLAIMS:
// "a driver was told to go to zone X". It is NOT a parking reservation - nothing is
// held for the driver and nothing stops anyone else parking there.
// State is lost when the server restarts (by design for this stage).
export const DEFAULT_TTL_MS = 10 * 60 * 1000;
export const MIN_TTL_MS = 5 * 60 * 1000;     // floor for ETA-based expiry
export const MAX_TTL_MS = 60 * 60 * 1000;    // ceiling (matches the API's ttlSeconds limit)
export const ETA_BUFFER_MS = 5 * 60 * 1000;  // fixed buffer: finding the entrance, queueing, parking
export const ETA_MARGIN = 0.25;              // +25% of the ETA: routing has no live traffic
const claims = new Map();

/** Claim lifetime from a driving ETA: ETA x 1.25 + 5 min, clamped to 5-60 min. ASSUMPTION, not tuned. */
export function ttlFromEta(etaSeconds) {
  const ms = Math.ceil(etaSeconds * 1000 * (1 + ETA_MARGIN)) + ETA_BUFFER_MS;
  return Math.min(MAX_TTL_MS, Math.max(MIN_TTL_MS, ms));
}
let seq = 0;

const toPublic = (c) => ({
  id: c.id, kind: 'simulated_soft_claim', isReservation: false,
  zoneId: c.zoneId, status: c.status, reason: c.reason ?? null,
  createdAt: new Date(c.createdAt).toISOString(), expiresAt: new Date(c.expiresAt).toISOString(),
  ttlSeconds: Math.round((c.expiresAt - c.createdAt) / 1000)
});

/** Marks pending claims past their expiry as 'expired'. Called before every read/write. */
export function expireStale(now = Date.now()) {
  for (const c of claims.values()) if (c.status === 'pending' && now >= c.expiresAt) c.status = 'expired';
}

/** One active claim per clientId. Same zone again -> returns the existing claim (duplicate:true).
 *  Different zone -> the old claim is cancelled ('superseded') and a new one is made. */
export function createClaim({ zoneId, clientId, ttlMs = DEFAULT_TTL_MS, now = Date.now() }) {
  expireStale(now);
  const existing = [...claims.values()].find((c) => c.clientId === clientId && c.status === 'pending');
  if (existing && existing.zoneId === zoneId) return { claim: toPublic(existing), duplicate: true };
  if (existing) { existing.status = 'cancelled'; existing.reason = 'superseded'; }
  const c = { id: `c-${++seq}`, zoneId, clientId, status: 'pending', createdAt: now, expiresAt: now + ttlMs };
  claims.set(c.id, c);
  return { claim: toPublic(c), duplicate: false, superseded: existing ? existing.id : null };
}

function transition(id, status, reason, now) {
  expireStale(now);
  const c = claims.get(id);
  if (!c) return { error: 'Claim not found', code: 404 };
  if (c.status !== 'pending') return { error: `Claim is already ${c.status}`, code: 409 };
  c.status = status; c.reason = reason;
  return { claim: toPublic(c) };
}
export const markArrived = (id, now = Date.now()) => transition(id, 'arrived', 'driver reported arrival', now);
export const cancelClaim = (id, now = Date.now()) => transition(id, 'cancelled', 'cancelled by driver', now);

/** { zoneId: numberOfPendingClaims } - what the recommender subtracts from availability. */
export function pendingCounts(now = Date.now()) {
  expireStale(now);
  const out = {};
  for (const c of claims.values()) if (c.status === 'pending') out[c.zoneId] = (out[c.zoneId] || 0) + 1;
  return out;
}
/** Public view of one claim (expiry applied first), or null. */
export function getClaim(id, now = Date.now()) { expireStale(now); const c = claims.get(id); return c ? toPublic(c) : null; }
export const listClaims = (now = Date.now()) => { expireStale(now); return [...claims.values()].map(toPublic); };
export const resetLedger = () => { claims.clear(); seq = 0; };
