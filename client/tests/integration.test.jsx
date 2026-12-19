// Real backend PROCESS (real engine, ledger, validation, routing client) + real React pages.
// Only the outermost edges are faked: OSRM is a local stub HTTP server (the sandbox has no internet)
// and browser APIs are jsdom fakes. A fresh backend is started per test so ledger state is isolated.
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import App from '../src/App.jsx';

// Leaflet needs real layout (not available in jsdom); the map itself is NOT covered by any automated test.
vi.mock('../src/components/MapView.jsx', async () => { const React = await import('react'); return { default: () => React.createElement('div', { 'data-testid': 'map' }) }; });
import { setGeo, setVisibility } from './helpers.js';

const realFetch = globalThis.fetch;
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const SERVER = path.resolve(process.cwd(), '../server/src/index.js');
let backend, osrm, base, osrmMode, osrmHits;

beforeEach(async () => {
  osrmMode = 'ok'; osrmHits = [];
  osrm = http.createServer((req, res) => {
    osrmHits.push(req.url);
    if (osrmMode === 'down') return req.socket.destroy();
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ code: 'Ok', routes: [{ distance: 3100, duration: 540, geometry: { coordinates: [[79.09, 21.15], [79.088, 21.146]] } }] }));
  });
  const osrmPort = await freePort(); await new Promise((r) => osrm.listen(osrmPort, r));
  const port = await freePort(); base = `http://localhost:${port}`;
  backend = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port), OSRM_BASE_URL: `http://localhost:${osrmPort}` } });
  await new Promise((resolve, reject) => { backend.stdout.on('data', (d) => /running on/.test(String(d)) && resolve()); backend.on('error', reject); setTimeout(() => reject(new Error('backend did not start')), 8000); });
  globalThis.fetch = (u, o) => realFetch(u.startsWith('/') ? base + u : u, o);   // pages use relative /api URLs (Vite proxy in dev)
  setGeo({ lat: 21.15, lng: 79.09 }); setVisibility('visible');
});
afterEach(async () => { backend.kill(); await new Promise((r) => osrm.close(r)); });
afterAll(() => { globalThis.fetch = realFetch; });
const api = (p, o) => realFetch(base + p, o).then((r) => r.json());
const demo = () => fireEvent.click(screen.getByRole('button', { name: /use demo destination/i }));

describe('integration: real backend + real pages', () => {
  it('driver flow: plan -> view (no claim) -> Navigate claims on the real ledger -> opens ZONE coordinates; ETA-based expiry', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => ({}));
    window.history.pushState({}, '', '/driver'); render(<App />); demo();
    const card = within(await screen.findByLabelText('Recommended parking'));
    expect(card.getByText(/9 min/)).toBeTruthy(); expect(card.getByText(/3\.1 km by road/)).toBeTruthy();
    const name = screen.getByRole('heading', { level: 2, name: /Demo:/ }).textContent;
    expect((await api('/api/claims')).claims).toHaveLength(0);                   // viewing != claiming

    fireEvent.click(screen.getByRole('button', { name: /navigate to parking/i }));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    const { claims } = await api('/api/claims'); expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ status: 'pending', isReservation: false, ttlSeconds: Math.ceil(540 * 1.25) + 300 });
    const zone = (await api('/api/parking')).zones.find((z) => z.id === claims[0].zoneId);
    expect(zone.name).toBe(name);
    expect(open.mock.calls[0][0]).toContain(`destination=${zone.location.lat},${zone.location.lng}`);
    expect(open.mock.calls[0][0]).not.toContain('21.1458,79.0882');             // not the original destination
    expect(osrmHits.some((u) => u.includes(`${zone.location.lng},${zone.location.lat}`))).toBe(true);   // drove-to-ZONE route was requested

    const next = await api('/api/parking/recommend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lat: 21.1458, lng: 79.0882, limit: 10, arrivalHour: (await api('/api/driver/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ destination: { lat: 21.1458, lng: 79.0882 } }) })).arrivalHour }) });
    expect(next.recommendations.find((r) => r.zone.id === zone.id).pendingClaims).toBe(1);   // next driver sees the soft claim
  });
  it('real recheck: leaving and returning triggers one re-plan and claim lookup against the real backend', async () => {
    vi.spyOn(window, 'open').mockImplementation(() => ({}));
    window.history.pushState({}, '', '/driver'); render(<App />); demo();
    fireEvent.click(await screen.findByRole('button', { name: /navigate to parking/i })); await screen.findByText(/Heading to/);
    const plans = () => globalThis.fetch.mock.calls.filter(([u]) => u === '/api/driver/plan').length;
    const wrapped = vi.fn(globalThis.fetch); globalThis.fetch = wrapped;
    setVisibility('hidden'); setVisibility('visible');
    expect(await screen.findByText(/Rechecked at/)).toBeTruthy();
    expect(plans()).toBe(1);                                                     // exactly one re-plan
    expect(wrapped.mock.calls.filter(([u]) => String(u).startsWith('/api/claims/c-')).length).toBe(1);   // and one claim-status lookup
    setVisibility('hidden'); setVisibility('visible'); await new Promise((r) => setTimeout(r, 200)); expect(plans()).toBe(1);   // no second recheck
  });
  it('geolocation denied: real recommendation, no routing performed', async () => {
    setGeo({ code: 1 }); window.history.pushState({}, '', '/driver'); render(<App />); demo();
    expect(await screen.findByLabelText('Recommended parking')).toBeTruthy(); expect(screen.getByText(/permission was denied/)).toBeTruthy(); expect(osrmHits).toHaveLength(0);
  });
  it('routing down: recommendation survives, no fake drive time, claim works with default expiry; status shows failure', async () => {
    osrmMode = 'down'; const open = vi.spyOn(window, 'open').mockImplementation(() => ({}));
    window.history.pushState({}, '', '/driver'); render(<App />); demo();
    const card = within(await screen.findByLabelText('Recommended parking'));
    expect(await card.findByText(/Driving time unavailable/)).toBeTruthy(); expect(card.queryByText(/by road/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /navigate to parking/i })); await waitFor(() => expect(open).toHaveBeenCalled());
    expect((await api('/api/claims')).claims[0].ttlSeconds).toBe(600);
    expect((await api('/api/status')).routing.lastOutcome).toBe('error');
  });
  it('dashboard: real factors x weights sum to the engine score; status reflects real claims', async () => {
    window.history.pushState({}, '', '/dashboard'); render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /pilot-area centre/i }));
    fireEvent.click((await screen.findByText('Primary recommendation')).closest('button'));
    const t = (await screen.findByText(/Score breakdown/)).parentElement.querySelector('table.factors');
    const rows = [...t.querySelectorAll('tbody tr:not(.total)')].map((tr) => ({ f: +tr.children[1].textContent, w: +tr.children[2].textContent }));
    const score = +t.querySelector('.total td:last-child').textContent;
    expect(Math.abs(rows.reduce((a, r) => a + r.w * r.f, 0) - score)).toBeLessThan(0.03);
    fireEvent.click(screen.getByRole('button', { name: /simulate driver claim/i }));
    expect(await within(screen.getByLabelText('System status')).findByText('1 (100%)')).toBeTruthy();
  });
});
