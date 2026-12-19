import { Router } from 'express';
import { getDrivingRoute, RoutingError } from '../services/routingService.js';
import { searchPlaces, GeocodeError } from '../services/geocodeService.js';

export const validPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
const router = Router();

// POST /api/route {from:{lat,lng}, to:{lat,lng}} -> real driving route (never a straight line)
router.post('/route', async (req, res) => {
  const { from, to } = req.body ?? {};
  if (!validPoint(from) || !validPoint(to)) return res.status(400).json({ error: 'from and to must be {lat,lng} numbers' });
  try { res.json({ route: await getDrivingRoute(from, to) }); }
  catch (e) {
    if (!(e instanceof RoutingError)) throw e;
    res.status(e.code === 'no_route' ? 404 : 502).json({ error: e.message, code: e.code });
  }
});

// GET /api/geocode?q=... -> up to 5 places (Nominatim)
router.get('/geocode', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 3 || q.length > 120) return res.status(400).json({ error: 'q must be 3-120 characters' });
  try { res.json({ source: 'OpenStreetMap Nominatim', results: await searchPlaces(q) }); }
  catch (e) {
    if (!(e instanceof GeocodeError)) throw e;
    res.status(e.code === 'too_fast' ? 429 : 502).json({ error: e.message, code: e.code });
  }
});
export default router;
