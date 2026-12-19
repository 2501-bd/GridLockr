import express from 'express';
import cors from 'cors';
import parkingRoutes from './routes/parking.js';
import claimRoutes from './routes/claims.js';
import toolRoutes from './routes/route.js';
import driverRoutes from './routes/driver.js';
import { getRoutingStatus } from './services/routingService.js';
import { getMeta } from './services/parkingService.js';
import { pendingCounts, listClaims } from './services/ledgerService.js';

export const app = express();
app.use(cors());           // lets the Vite dev server (another port) call this API
app.use(express.json());
app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'gridlockr-api' }));
app.use('/api/parking', parkingRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/driver', driverRoutes);
app.use('/api', toolRoutes);
// Real system state only: dataset status, ledger counts, and the outcome of the last routing call.
app.get('/api/status', (_req, res) => {
  const claims = listClaims();
  res.json({ service: 'gridlockr-api', time: new Date().toISOString(), dataset: getMeta(), routing: getRoutingStatus(),
    claims: { pendingByZone: pendingCounts(), totalPending: Object.values(pendingCounts()).reduce((a, b) => a + b, 0), totalCreatedThisRun: claims.length } });
});
app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Internal server error' }); });
