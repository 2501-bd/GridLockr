import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import App from '../src/App.jsx';
import { mockBackend, rec, ZA, ZB } from './helpers.js';

// Leaflet needs real layout; the map itself is NOT exercised here (see limitations). Stub it.
vi.mock('../src/components/MapView.jsx', async () => { const React = await import('react'); return { default: () => React.createElement('div', { 'data-testid': 'map' }) }; });

const WEIGHTS = { distance: 0.35, availability: 0.3, suitability: 0.15, reliability: 0.2 };
const zonesBody = { meta: { status: 'DEMO_SEED', datasetId: 'demo-set', lastUpdated: '2026-12-18T00:00:00Z', pilotCenter: { lat: 21.1458, lng: 79.0882 } },
  zones: [ZA, ZB, { ...ZB, id: 'z-U', name: 'Demo: Unverified', legality: { status: 'unverified', evidence: 'x' } }, { ...ZB, id: 'z-P', name: 'Demo: Prohibited', legality: { status: 'verified_prohibited', evidence: 'x' } }] };
const statusBody = (pending = {}) => ({ service: 'gridlockr-api', time: '2026-12-19T10:00:00Z', dataset: { datasetId: 'demo-set', status: 'DEMO_SEED' },
  routing: { provider: 'OSRM (public demo server)', lastOutcome: 'none', lastAt: null, lastError: null },
  claims: { pendingByZone: pending, totalPending: Object.values(pending).reduce((a, b) => a + b, 0), totalCreatedThisRun: 3 } });
const recommendBody = { weights: WEIGHTS, query: {}, excluded: [{ id: 'z-U', name: 'Demo: Unverified', reason: 'Legality not verified - help verify this spot', legalityStatus: 'unverified' }],
  recommendations: [rec(1, ZA, { score: 0.69, factors: { distance: 0.7, availability: 0.6, suitability: 1, reliability: 0.35 }, pendingClaims: 2, explanation: ['240 m walk (approx.)', '2 driver(s) already en route'] }), rec(2, ZB)], notice: 'n' };

let log;
const calls = (m, p) => log.filter((c) => c.method === m && c.url.startsWith(p));
function backend(over = {}) {
  log = mockBackend({
    'GET /api/parking': () => ({ body: zonesBody }), 'GET /api/status': () => ({ body: statusBody({ 'z-A': 2, 'z-B': 1 }) }),
    'POST /api/parking/recommend': () => ({ body: recommendBody }), 'POST /api/claims': () => ({ status: 201, body: { claim: { id: 'c-9', zoneId: 'z-A', status: 'pending', expiresAt: '2026-12-19T10:10:00Z' } } }), ...over });
}
beforeEach(() => { window.history.pushState({}, '', '/dashboard'); });

describe('/dashboard', () => {
  it('shows demo banner, legend with REAL zone counts, and system status from /api/status', async () => {
    backend(); render(<App />);
    expect(await screen.findByText(/Judge dashboard/)).toBeTruthy();
    expect(screen.getByText(/Demo data\./)).toBeTruthy();
    const legend = within(screen.getByLabelText('Map legend'));
    const li = (re) => legend.getByText(re).closest('li').textContent;
    expect(li(/Marked allowed/)).toContain('2 zone(s) in dataset');           // z-A, z-B
    expect(li(/NOT verified/)).toContain('1 zone(s) in dataset');
    expect(li(/prohibited/)).toContain('1 zone(s) in dataset');
    const sys = within(await screen.findByLabelText('System status'));
    expect(await sys.findByText(/DEMO_SEED/)).toBeTruthy(); expect(sys.getByText(/not called yet this run/)).toBeTruthy();
    expect(sys.getByText(/3 created since server start/)).toBeTruthy();
  });
  it('demand distribution is derived from active claims only', async () => {
    backend(); render(<App />); const sys = within(await screen.findByLabelText('System status'));
    expect(await sys.findByText('2 (67%)')).toBeTruthy(); expect(sys.getByText('1 (33%)')).toBeTruthy();
  });
  it('empty ledger: states there is no demand data instead of inventing any', async () => {
    backend({ 'GET /api/status': () => ({ body: statusBody({}) }) }); render(<App />);
    expect(await screen.findByText(/No active soft claims/)).toBeTruthy();
  });
  it('backend status failure is shown, not hidden', async () => {
    backend({ 'GET /api/status': () => ({ status: 500, body: { error: 'boom' } }) }); render(<App />);
    expect(await screen.findByText(/Backend status unavailable: boom/)).toBeTruthy();
  });
  it('recommendations: primary vs alternative; details show real score, factors, weights, contributions, expandable explanation', async () => {
    backend(); render(<App />); fireEvent.click(await screen.findByRole('button', { name: /pilot-area centre/i }));
    expect(await screen.findByText('Primary recommendation')).toBeTruthy(); expect(screen.getByText('Alternative')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Demo: Lot A/ }));
    const d = await screen.findByText(/Score breakdown \(rank 1 — primary\)/);
    const table = within(d.parentElement.querySelector('table.factors'));
    const dist = table.getByText('Distance').closest('tr').children;                                    // value, weight, contribution
    expect([dist[1].textContent, dist[2].textContent]).toEqual(['0.70', '0.35']);
    expect(dist[3].textContent).toContain('0.24');                                                     // 0.35 x 0.7 = 0.2449999... -> 0.24 (2-dp display)
    expect(table.getByText('0.69')).toBeTruthy();                                                      // engine score, verbatim
    const why = screen.getByText('Why this rank').closest('details'); expect(why.open).toBe(false);    // expandable, collapsed
    expect(within(why).getByText(/2 driver\(s\) already en route/)).toBeTruthy();
    expect(screen.getByText('2 soft claim(s)')).toBeTruthy();                                         // pending arrivals
    expect(screen.getByText(/Freshness/)).toBeTruthy(); expect(screen.getAllByText('Reliability').find((el) => el.nextSibling?.textContent.includes('of 1')).nextSibling.textContent).toBe('0.35 of 1');
  });
  it('excluded zone: reason shown and no score/claim controls', async () => {
    backend(); render(<App />); fireEvent.click(await screen.findByRole('button', { name: /pilot-area centre/i }));
    fireEvent.click(await screen.findByText(/Demo: Unverified — Legality not verified/));
    expect(await screen.findByText(/Not recommended: Legality not verified/)).toBeTruthy();
    expect(screen.queryByText(/Score breakdown/)).toBeNull(); expect(screen.queryByRole('button', { name: /simulate driver claim/i })).toBeNull();
  });
  it('simulate claim: uses dashboard client id (separate from driver) and refreshes results + status', async () => {
    backend(); render(<App />); fireEvent.click(await screen.findByRole('button', { name: /pilot-area centre/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Demo: Lot A/ })); fireEvent.click(await screen.findByRole('button', { name: /simulate driver claim/i }));
    await waitFor(() => expect(calls('POST', '/api/claims')).toHaveLength(1));
    expect(calls('POST', '/api/claims')[0].body.clientId).toBe(localStorage.getItem('gridlockr.dashboardClientId'));
    expect(localStorage.getItem('gridlockr.clientId')).toBeNull();
    await waitFor(() => expect(calls('GET', '/api/status').length).toBeGreaterThanOrEqual(2));
    expect(screen.queryByRole('link', { name: /navigate/i })).toBeNull();      // no navigation that bypasses the claim flow
  });
  it('API error on recommend is shown', async () => {
    backend({ 'POST /api/parking/recommend': () => ({ status: 500, body: { error: 'Internal server error' } }) }); render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /pilot-area centre/i })); expect(await screen.findByText(/Internal server error/)).toBeTruthy();
  });
  it('backend unreachable shows a clear error', async () => {
    backend({ 'GET /api/parking': () => new TypeError('x') }); render(<App />); expect(await screen.findByText(/Cannot reach the GridLockr server/)).toBeTruthy();
  });
});

describe('routing between pages', () => {
  it('/ -> driver, /dashboard -> dashboard, unknown -> not found', async () => {
    backend(); window.history.pushState({}, '', '/'); const a = render(<App />); expect(await screen.findByText('Where are you going?')).toBeTruthy(); a.unmount();
    window.history.pushState({}, '', '/dashboard'); const b = render(<App />); expect(await screen.findByText(/Judge dashboard/)).toBeTruthy(); b.unmount();
    window.history.pushState({}, '', '/nope'); render(<App />); expect(screen.getByText('Page not found')).toBeTruthy();
  });
  it('in-app links switch routes without reload', async () => {
    backend(); window.history.pushState({}, '', '/driver'); render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^dashboard$/i })); expect(await screen.findByText(/Judge dashboard/)).toBeTruthy(); expect(window.location.pathname).toBe('/dashboard');
    fireEvent.click(screen.getByRole('button', { name: /driver view/i })); expect(await screen.findByText('Where are you going?')).toBeTruthy();
  });
});
