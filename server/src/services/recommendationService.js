// Rule-based, deterministic recommender. No ML, no network.
// Pipeline: candidates -> hard filters -> factor scores -> weighted rank -> explanations.
import { getZonesNear, getProfiles } from './parkingService.js';
import { pendingCounts } from './ledgerService.js';

export const WEIGHTS = { distance: 0.35, availability: 0.30, suitability: 0.15, reliability: 0.20 };
export const DETOUR = 1.3;           // walking path ~ 1.3 x straight line (assumption)
export const MAX_RADIUS_M = 800;     // ~10 min walk
const SUIT = { off_street_lot: 1.0, multi_storey: 1.0, designated_on_street: 0.85, side_lane: 0.7 };
const TRUST = { curated: 0.7, osm: 0.6, reported: 0.8, simulated: 0.5, unknown: 0.2 };

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const r2 = (x) => Math.round(x * 100) / 100;

/** Hard filters: return a reason string if the zone must be excluded, else null. */
export function hardFilterReason(z, vehicleType) {
  if (z.legality.status === 'verified_prohibited') return 'Parking is prohibited here';
  if (z.legality.status !== 'verified_allowed') return 'Legality not verified - help verify this spot';
  if (!z.vehicleTypes.includes(vehicleType)) return `Not suitable for ${vehicleType}`;
  return null;
}

function scoreZone(z, walkM, hour, profiles, now, pending = 0) {
  const sDist = clamp(1 - walkM / MAX_RADIUS_M);
  const cap = z.capacity.value;
  const profile = z.occupancyProfile && profiles[z.occupancyProfile];
  let freeEst = null, baseFree = null, sAvail = 0.3, occ = null; // 0.3 = neutral-low when unknown
  if (cap && profile) {
    occ = profile[hour];
    baseFree = Math.round(cap * (1 - occ));
    freeEst = Math.max(0, baseFree - pending); // effective availability = baseline - drivers already en route
    sAvail = clamp(freeEst / Math.max(5, 0.2 * cap));
  }
  const sSuit = SUIT[z.type] ?? 0.5;
  const trust = Math.min(TRUST[z.provenance.occupancy] ?? 0.2, TRUST[z.provenance.capacity] ?? 0.2);
  const ageDays = (now - new Date(z.lastUpdated)) / 86400000;
  const sRel = clamp(trust * Math.exp(-ageDays / 90));
  const total = WEIGHTS.distance * sDist + WEIGHTS.availability * sAvail +
    WEIGHTS.suitability * sSuit + WEIGHTS.reliability * sRel;
  return { factors: { distance: sDist, availability: sAvail, suitability: sSuit, reliability: sRel },
    total, freeEst, baseFree, pending, occ, ageDays };
}

function explain(z, walkM, s) {
  const out = [`${walkM} m walk (approx.)`];
  out.push(s.freeEst === null
    ? 'Availability unknown (no capacity/occupancy data) - treated cautiously'
    : `~${s.freeEst} of ${z.capacity.value} spaces estimated free [SIMULATED hourly baseline, not live]`);
  if (s.pending > 0) out.push(`${s.pending} driver(s) already en route (simulated soft claims, not reservations) - baseline ${s.baseFree} reduced`);
  out.push(`Type: ${z.type.replace(/_/g, ' ')}`);
  out.push(`Data reliability ${r2(s.factors.reliability)} (source: ${z.dataSource}, updated ${Math.round(s.ageDays)} days ago)`);
  return out;
}

/**
 * @param {{lat:number,lng:number,vehicleType?:string,arrivalHour?:number,radiusM?:number,limit?:number}} q
 */
export function recommend(q, now = new Date(), pending = pendingCounts(now.getTime())) {
  const { lat, lng, vehicleType = 'car', radiusM = MAX_RADIUS_M, limit = 3 } = q;
  const hour = Number.isInteger(q.arrivalHour) ? q.arrivalHour : now.getHours();
  const profiles = getProfiles();
  // 1. candidates: straight-line distance, widened so the detour factor can't hide a zone
  const candidates = getZonesNear(lat, lng, radiusM);
  const eligible = [], excluded = [];
  for (const z of candidates) {                       // 2. hard filters
    const why = hardFilterReason(z, vehicleType);
    why ? excluded.push({ id: z.id, name: z.name, reason: why, legalityStatus: z.legality.status }) : eligible.push(z);
  }
  const ranked = eligible.map((z) => {                // 3. scoring
    const walkM = Math.round(z.distanceM * DETOUR);
    const s = scoreZone(z, walkM, hour, profiles, now, pending[z.id] || 0);
    return { z, walkM, s };
  }).filter((r) => r.walkM <= radiusM)
    .sort((a, b) => b.s.total - a.s.total || a.z.id.localeCompare(b.z.id)) // deterministic tie-break
    .slice(0, limit)
    .map((r, i) => ({                                 // 4. explanation
      rank: i + 1, zone: r.z, walkM: r.walkM, score: r2(r.s.total),
      factors: Object.fromEntries(Object.entries(r.s.factors).map(([k, v]) => [k, r2(v)])),
      estimatedFree: r.s.freeEst, pendingClaims: r.s.pending,
      explanation: explain(r.z, r.walkM, r.s),
      labels: { legality: r.z.legality.status, occupancy: r.z.provenance.occupancy, isLive: false }
    }));
  return { query: { lat, lng, vehicleType, arrivalHour: hour, radiusM }, weights: WEIGHTS, recommendations: ranked, excluded,
    notice: ranked.length ? 'Availability figures are simulated baselines, not live data.'
      : 'No verified legal zones found within range. Try a larger radius or a different destination.' };
}
