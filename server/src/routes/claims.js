import { Router } from 'express';
import { getZoneById } from '../services/parkingService.js';
import { hardFilterReason } from '../services/recommendationService.js';
import { createClaim, markArrived, cancelClaim, listClaims, pendingCounts, getClaim, ttlFromEta, DEFAULT_TTL_MS } from '../services/ledgerService.js';

const router = Router();
const NOTE = 'Simulated soft claim: nothing is reserved or held for the driver.';

router.get('/', (_req, res) => res.json({ note: NOTE, pendingByZone: pendingCounts(), claims: listClaims() }));

router.post('/', (req, res) => {
  const { zoneId, clientId, vehicleType = 'car', ttlSeconds, etaSeconds } = req.body ?? {};
  if (typeof clientId !== 'string' || !clientId.trim() || clientId.length > 64) return res.status(400).json({ error: 'clientId must be a non-empty string (max 64 chars)' });
  const zone = typeof zoneId === 'string' ? getZoneById(zoneId) : null;
  if (!zone) return res.status(404).json({ error: 'Unknown zoneId' });
  const why = hardFilterReason(zone, vehicleType);       // same safety rules as recommendations
  if (why) return res.status(409).json({ error: `Zone cannot be claimed: ${why}` });
  if (ttlSeconds !== undefined && !(ttlSeconds >= 10 && ttlSeconds <= 3600)) return res.status(400).json({ error: 'ttlSeconds must be 10-3600' });
  if (etaSeconds !== undefined && !(typeof etaSeconds === 'number' && Number.isFinite(etaSeconds) && etaSeconds >= 0 && etaSeconds <= 86400)) return res.status(400).json({ error: 'etaSeconds must be a number 0-86400' });
  // Expiry: explicit ttlSeconds wins; else driving ETA + buffer; else the fixed default.
  const ttlBasis = ttlSeconds ? 'explicit' : etaSeconds !== undefined ? 'eta_plus_buffer' : 'default';
  const ttlMs = ttlSeconds ? ttlSeconds * 1000 : etaSeconds !== undefined ? ttlFromEta(etaSeconds) : DEFAULT_TTL_MS;
  const out = createClaim({ zoneId, clientId: clientId.trim(), ttlMs });
  res.status(out.duplicate ? 200 : 201).json({ note: NOTE, ttlBasis: out.duplicate ? undefined : ttlBasis, ...out });
});

router.get('/:id', (req, res) => {
  const claim = getClaim(req.params.id);
  claim ? res.json({ note: NOTE, claim }) : res.status(404).json({ error: 'Claim not found' });
});

const act = (fn) => (req, res) => {
  const out = fn(req.params.id);
  out.error ? res.status(out.code).json({ error: out.error }) : res.json({ note: NOTE, ...out });
};
router.post('/:id/arrive', act(markArrived));
router.post('/:id/cancel', act(cancelClaim));
export default router;
