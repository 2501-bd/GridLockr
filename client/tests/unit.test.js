import { describe, it, expect, vi } from 'vitest';
import { normalize } from '../src/router.js';
import { getClientId } from '../src/clientId.js';
import { getPosition } from '../src/geo.js';
import { navUrl, fmtDuration, fmtDistance } from '../src/labels.js';
import { setGeo, zone } from './helpers.js';
import fs from 'node:fs';
import path from 'node:path';

describe('router', () => {
  it('maps paths', () => {
    expect(normalize('/driver')).toBe('/driver'); expect(normalize('/dashboard/')).toBe('/dashboard');
    expect(normalize('/')).toBe('/driver'); expect(normalize('/nope')).toBeNull();
  });
});

describe('stable client id', () => {
  it('is generated once and reused', () => {
    const a = getClientId(); expect(a).toMatch(/^web-/); expect(a.length).toBeLessThanOrEqual(64);
    expect(getClientId()).toBe(a); expect(localStorage.getItem('gridlockr.clientId')).toBe(a);
  });
  it('replaces a corrupt stored value', () => { localStorage.setItem('gridlockr.clientId', 'bad id!'); expect(getClientId()).toMatch(/^web-/); });
  it('falls back to a stable in-memory id when storage is blocked', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const a = getClientId('k-blocked'); expect(getClientId('k-blocked')).toBe(a); spy.mockRestore();
  });
  it('driver and dashboard ids are independent', () => { expect(getClientId('gridlockr.dashboardClientId')).not.toBe(getClientId()); });
});

describe('geolocation wrapper', () => {
  it('success', async () => { setGeo({ lat: 1, lng: 2 }); expect(await getPosition()).toMatchObject({ ok: true, lat: 1, lng: 2 }); });
  it.each([[1, 'denied'], [2, 'unavailable'], [3, 'timeout']])('error code %i -> %s', async (code, reason) => {
    setGeo({ code }); const r = await getPosition(); expect(r.ok).toBe(false); expect(r.reason).toBe(reason); expect(r.message).toBeTruthy();
  });
  it('unsupported browser', async () => { setGeo('missing'); expect((await getPosition()).reason).toBe('unsupported'); });
  it('insecure context', async () => {
    setGeo({ lat: 1, lng: 2 }); Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    expect((await getPosition()).reason).toBe('insecure'); Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  });
});

describe('labels', () => {
  it('navigation URL targets the zone coordinates and driving mode', () => {
    const u = navUrl(zone('z', 'n', 21.143, 79.087)); expect(u).toContain('destination=21.143,79.087'); expect(u).toContain('travelmode=driving');
  });
  it('formats', () => { expect(fmtDuration(30)).toBe('1 min'); expect(fmtDuration(780)).toBe('13 min'); expect(fmtDuration(3900)).toBe('1 h 5 min'); expect(fmtDistance(420)).toBe('420 m'); expect(fmtDistance(4200)).toBe('4.2 km'); });
});

describe('static mobile-readiness checks (NOT a layout test)', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css'), 'utf8');
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  it('has viewport meta', () => expect(html).toMatch(/name="viewport"[^>]*width=device-width/));
  it('has a mobile breakpoint for the dashboard', () => expect(css).toMatch(/@media \(max-width: 800px\)/));
  it('driver buttons/inputs have >=44px min touch height', () => expect(css).toMatch(/\.d-card \.btn, \.d-search input \{ min-height: 48px/));
  it('driver column is capped for phones and uses dvh', () => { expect(css).toMatch(/\.driver \{ max-width: 560px/); expect(css).toMatch(/100dvh/); });
});
