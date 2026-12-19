// Driver workflow endpoint. Orchestrates existing pieces; the ranking itself is recommend() - unchanged.
// It does NOT create a claim: viewing a recommendation never claims anything.
import { Router } from 'express';
import { getMeta } from '../services/parkingService.js';
import { recommend, MAX_RADIUS_M } from '../services/recommendationService.js';
import { getDrivingRoute, RoutingError } from '../services/routingService.js';
import { localHour } from '../utils/time.js';
import { validPoint } from './route.js';

const router = Router();
const routeOrError = async (from, to) => {
  try { return { driving: await getDrivingRoute(from, to) }; }
  catch (e) { if (e instanceof RoutingError) return { drivingError: { code: e.code, message: e.message } }; throw e; }
};
const shape = (r, now) => ({
  rank: r.rank, zone: r.zone, walkM: r.walkM, score: r.score, factors: r.factors,
  estimatedFree: r.estimatedFree, pendingClaims: r.pendingClaims, explanation: r.explanation, labels: r.labels,
  walking: { distanceM: r.walkM, method: 'estimate: straight-line x 1.3, not a routed walking path' },
  confidence: { reliability: r.factors.reliability, availabilityIsLive: false, availabilityBasis: r.zone.provenance.occupancy,
    dataSource: r.zone.dataSource, lastUpdated: r.zone.lastUpdated, ageDays: Math.round((now - new Date(r.zone.lastUpdated)) / 86400000) }
});

// POST /api/driver/plan {destination:{lat,lng}, origin?:{lat,lng}, vehicleType?}
router.post('/plan', async (req, res) => {
  const { destination, origin, vehicleType = 'car' } = req.body ?? {};
  if (!validPoint(destination)) return res.status(400).json({ error: 'destination must be {lat,lng} numbers' });
  if (origin !== undefined && origin !== null && !validPoint(origin)) return res.status(400).json({ error: 'origin must be {lat,lng} numbers' });
  if (!['car', 'two_wheeler'].includes(vehicleType)) return res.status(400).json({ error: "vehicleType must be 'car' or 'two_wheeler'" });

  const now = new Date();
  const tz = getMeta().timezone || 'Asia/Kolkata';
  // Arrival hour is derived, never asked: now + driving ETA to the destination; "now" if that is unknown.
  let arrivalHour = localHour(now, tz), arrivalBasis = origin ? 'assumed_now_routing_failed' : 'assumed_now_no_location', toDestination = null, toDestinationError = null;
  if (origin) {
    const r = await routeOrError(origin, destination);
    if (r.driving) { toDestination = { distanceM: r.driving.distanceM, durationS: r.driving.durationS };
      arrivalHour = localHour(new Date(now.getTime() + r.driving.durationS * 1000), tz); arrivalBasis = 'now_plus_driving_eta'; }
    else toDestinationError = r.drivingError;
  }
  const rec = recommend({ lat: destination.lat, lng: destination.lng, vehicleType, arrivalHour, radiusM: MAX_RADIUS_M, limit: 3 }, now);
  const shaped = rec.recommendations.map((r) => shape(r, now.getTime()));
  const primary = shaped[0] ?? null;
  if (primary && origin) Object.assign(primary, await routeOrError(origin, primary.zone.location)); // drive to the ZONE, not the destination

  res.json({
    meta: getMeta(), query: rec.query, weights: rec.weights, generatedAt: now.toISOString(),
    arrivalHour, arrivalBasis, destinationTrip: toDestination, destinationTripError: toDestinationError,
    hasOrigin: Boolean(origin), primary, alternatives: shaped.slice(1), excluded: rec.excluded, notice: rec.notice
  });
});
export default router;
