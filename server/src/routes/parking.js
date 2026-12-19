import { Router } from 'express';
import { getAllZones, getMeta, getZonesNear } from '../services/parkingService.js';
import { recommend, MAX_RADIUS_M } from '../services/recommendationService.js';

const router = Router();
const bad = (res, msg) => res.status(400).json({ error: msg });
const validLatLng = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

router.get('/', (_req, res) => res.json({ meta: getMeta(), count: getAllZones().length, zones: getAllZones() }));

router.get('/nearby', (req, res) => {
  const lat = Number(req.query.lat), lng = Number(req.query.lng), radius = Number(req.query.radius ?? MAX_RADIUS_M);
  if (!validLatLng(lat, lng)) return bad(res, 'lat and lng are required numbers');
  if (!(radius > 0 && radius <= 5000)) return bad(res, 'radius must be 1-5000 metres');
  const zones = getZonesNear(lat, lng, radius);
  res.json({ meta: getMeta(), count: zones.length, zones });
});

router.post('/recommend', (req, res) => {
  const { lat, lng, vehicleType = 'car', arrivalHour, radiusM = MAX_RADIUS_M, limit = 3 } = req.body ?? {};
  if (!validLatLng(lat, lng)) return bad(res, 'lat and lng are required numbers');
  if (!['car', 'two_wheeler'].includes(vehicleType)) return bad(res, "vehicleType must be 'car' or 'two_wheeler'");
  if (arrivalHour !== undefined && !(Number.isInteger(arrivalHour) && arrivalHour >= 0 && arrivalHour <= 23)) return bad(res, 'arrivalHour must be an integer 0-23');
  if (!(radiusM > 0 && radiusM <= 5000)) return bad(res, 'radiusM must be 1-5000');
  res.json({ meta: getMeta(), ...recommend({ lat, lng, vehicleType, arrivalHour, radiusM, limit }) });
});

export default router;
