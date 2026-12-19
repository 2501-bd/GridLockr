import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import App from '../src/App.jsx';
import { mockBackend, setGeo, setVisibility, planBody, claimBody, rec, ZA, ZB, DRIVING } from './helpers.js';

const HERE = { lat: 21.15, lng: 79.09 };
let log, order, openSpy;
const calls = (m, p) => log.filter((c) => c.method === m && c.url.startsWith(p));
const go = () => { window.history.pushState({}, '', '/driver'); return render(<App />); };
const demo = () => fireEvent.click(screen.getByRole('button', { name: /use demo destination/i }));
const navBtn = () => screen.findByRole('button', { name: /navigate to parking/i });

function backend(over = {}) {
  order = [];
  log = mockBackend({
    'POST /api/driver/plan': () => ({ body: planBody() }),
    'POST /api/claims': (b) => { order.push('claim'); return { status: 201, body: claimBody(b.zoneId) }; },
    'GET /api/claims/': () => ({ body: claimBody('z-A') }),
    'POST /api/route': () => ({ body: { route: DRIVING } }),
    'GET /api/geocode': () => ({ body: { results: [{ name: 'Sitabuldi, Nagpur', lat: 21.14, lng: 79.08 }] } }),
    ...over
  });
}
beforeEach(() => {
  setGeo(HERE); setVisibility('visible');
  openSpy = vi.spyOn(window, 'open').mockImplementation(() => { order.push('open'); return {}; });
});

describe('/driver: recommendation', () => {
  it('after choosing a destination: asks location, sends origin+destination, shows ONE best zone with required info', async () => {
    backend(); go(); demo();
    expect(await screen.findByRole('heading', { name: 'Demo: Lot A' })).toBeTruthy();
    const body = calls('POST', '/api/driver/plan')[0].body;
    expect(body.origin).toEqual(HERE); expect(body.destination).toMatchObject({ lat: 21.1458, lng: 79.0882 });
    expect(body).not.toHaveProperty('arrivalHour');                         // driver never supplies arrival time
    const card = within(screen.getByLabelText('Recommended parking'));
    expect(card.getByText(/13 min/)).toBeTruthy();                          // driving ETA
    expect(card.getByText(/4\.2 km by road/)).toBeTruthy();
    expect(card.getByText(/≈ 240 m/)).toBeTruthy();                         // walking, labelled estimate
    expect(card.getByText(/not a routed walk/)).toBeTruthy();
    expect(card.getByText(/~12 of 30 spaces estimated free/)).toBeTruthy();
    expect(card.getByText(/simulated baseline, not live/)).toBeTruthy();
    expect(card.getByText(/Data reliability 0\.35/)).toBeTruthy();          // confidence
    expect(card.getByText(/updated 1 day/)).toBeTruthy();                   // freshness
    expect(screen.queryByText('Demo: Lane B', { selector: 'h2' })).toBeNull(); // alternatives are not primary content
  });
  it('viewing a recommendation creates NO claim', async () => {
    backend(); go(); demo(); await navBtn();
    expect(calls('POST', '/api/claims')).toHaveLength(0);
  });
  it('alternatives are collapsed and switching is explicit; no plan re-run; ETA fetched on demand', async () => {
    backend(); go(); demo(); await navBtn();
    const summary = screen.getByText(/Other options \(2\)/); expect(summary.closest('details').open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Demo: Lane B/ }));
    expect(await screen.findByRole('heading', { name: 'Demo: Lane B' })).toBeTruthy();
    expect(screen.getByText('Your choice')).toBeTruthy();
    expect(calls('POST', '/api/driver/plan')).toHaveLength(1);
    await waitFor(() => expect(calls('POST', '/api/route')).toHaveLength(1));
    expect(calls('POST', '/api/route')[0].body).toEqual({ from: HERE, to: ZB.location });
  });
  it('vehicle change is an explicit re-plan with the chosen vehicle', async () => {
    backend(); go(); demo(); await navBtn();
    fireEvent.click(screen.getByRole('button', { name: /two-wheeler/i }));
    await waitFor(() => expect(calls('POST', '/api/driver/plan')).toHaveLength(2));
    expect(calls('POST', '/api/driver/plan')[1].body.vehicleType).toBe('two_wheeler');
  });
  it('no recommendation available: shows notice, no Navigate button', async () => {
    backend({ 'POST /api/driver/plan': () => ({ body: planBody({ primary: null, alternatives: [], notice: 'No verified legal zones found within range.' }) }) });
    go(); demo(); expect(await screen.findByText(/No verified legal zones/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /navigate to parking/i })).toBeNull();
  });
});

describe('/driver: destination search', () => {
  it('search -> pick result -> plan uses that destination', async () => {
    backend(); go();
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'sitabuldi' } });
    fireEvent.click(screen.getByRole('button', { name: /^search/i }));
    fireEvent.click(await screen.findByText('Sitabuldi, Nagpur'));
    await screen.findByRole('heading', { name: 'Demo: Lot A' });
    expect(calls('POST', '/api/driver/plan')[0].body.destination).toEqual({ lat: 21.14, lng: 79.08 });
    expect(calls('GET', '/api/geocode')[0].url).toContain('q=sitabuldi');
  });
  it('search failure shows an error and keeps the demo destination usable', async () => {
    backend({ 'GET /api/geocode': () => ({ status: 502, body: { error: 'Place search is unavailable right now' } }) }); go();
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'sitabuldi' } });
    fireEvent.click(screen.getByRole('button', { name: /^search/i }));
    expect(await screen.findByText(/Place search is unavailable/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /use demo destination/i })).toBeTruthy();
  });
  it('too-short query is rejected client-side without a request', async () => {
    backend(); go(); fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'ab' } });
    fireEvent.click(screen.getByRole('button', { name: /^search/i }));
    expect(await screen.findByText(/at least 3 characters/)).toBeTruthy(); expect(calls('GET', '/api/geocode')).toHaveLength(0);
  });
});

describe('/driver: geolocation scenarios', () => {
  it.each([[1, /permission was denied/], [2, /could not determine/], [3, /took too long/]])('error %i: still recommends, no origin sent, no driving time, retry offered', async (code, msg) => {
    setGeo({ code }); backend({ 'POST /api/driver/plan': () => ({ body: planBody({ hasOrigin: false, arrivalBasis: 'assumed_now_no_location', primary: rec(1, ZA) }) }) });
    go(); demo();
    expect(await screen.findByText(msg)).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Demo: Lot A' })).toBeTruthy();
    expect(calls('POST', '/api/driver/plan')[0].body).not.toHaveProperty('origin');
    expect(screen.getByText(/location not shared/)).toBeTruthy();
    expect(screen.getByText(/Arrival time assumed to be now/)).toBeTruthy();
    expect(screen.queryByText(/ min\b.*by road/)).toBeNull();
    expect(screen.getByRole('button', { name: /try location again/i })).toBeTruthy();
  });
  it('retry after denial succeeds once permission is granted', async () => {
    setGeo({ code: 1 }); backend(); go(); demo(); await screen.findByText(/permission was denied/);
    setGeo(HERE); fireEvent.click(screen.getByRole('button', { name: /try location again/i }));
    await waitFor(() => expect(calls('POST', '/api/driver/plan')[1].body.origin).toEqual(HERE));
    await waitFor(() => expect(screen.queryByText(/permission was denied/)).toBeNull());
  });
  it('unsupported browser behaves like denied', async () => {
    setGeo('missing'); backend(); go(); demo(); expect(await screen.findByText(/does not support location/)).toBeTruthy();
    expect(calls('POST', '/api/driver/plan')[0].body).not.toHaveProperty('origin');
  });
  it('Navigate without location still claims (no ETA, default expiry) then opens navigation', async () => {
    setGeo({ code: 1 }); backend({ 'POST /api/driver/plan': () => ({ body: planBody({ hasOrigin: false, primary: rec(1, ZA) }) }) });
    go(); demo(); fireEvent.click(await navBtn());
    await waitFor(() => expect(openSpy).toHaveBeenCalled());
    expect(calls('POST', '/api/claims')[0].body).not.toHaveProperty('etaSeconds');
  });
});

describe('/driver: routing / API failures', () => {
  it('routing failure: recommendation shown, error explained, no invented ETA, claim has no etaSeconds', async () => {
    backend({ 'POST /api/driver/plan': () => ({ body: planBody({ primary: rec(1, ZA, { drivingError: { code: 'unreachable', message: 'Routing service could not be reached' } }) }) }) });
    go(); demo(); expect(await screen.findByText(/Driving time unavailable/)).toBeTruthy();
    expect(screen.getByText(/Routing service could not be reached/)).toBeTruthy();
    expect(screen.queryByText(/by road/)).toBeNull();
    fireEvent.click(await navBtn()); await waitFor(() => expect(openSpy).toHaveBeenCalled());
    expect(calls('POST', '/api/claims')[0].body).not.toHaveProperty('etaSeconds');
  });
  it('alternative ETA lookup failure shows unavailable, not a made-up number', async () => {
    backend({ 'POST /api/route': () => ({ status: 502, body: { error: 'Routing service did not answer within 6s' } }) });
    go(); demo(); await navBtn(); fireEvent.click(screen.getByRole('button', { name: /Demo: Lane B/ }));
    expect(await screen.findByText(/did not answer within 6s/)).toBeTruthy();
  });
  it('plan request fails (backend down): error + working retry', async () => {
    let fail = true; backend({ 'POST /api/driver/plan': () => (fail ? new TypeError('x') : { body: planBody() }) });
    go(); demo(); expect(await screen.findByText(/Cannot reach the GridLockr server/)).toBeTruthy();
    fail = false; fireEvent.click(screen.getByRole('button', { name: /^retry/i }));
    expect(await screen.findByRole('heading', { name: 'Demo: Lot A' })).toBeTruthy();
  });
  it('plan returns 400 -> message shown', async () => {
    backend({ 'POST /api/driver/plan': () => ({ status: 400, body: { error: 'destination must be {lat,lng} numbers' } }) });
    go(); demo(); expect(await screen.findByText(/destination must be/)).toBeTruthy();
  });
});

describe('/driver: claim + navigation', () => {
  it('claim is confirmed BEFORE navigation opens; navigation targets the ZONE coordinates; ETA drives expiry', async () => {
    backend(); go(); demo(); fireEvent.click(await navBtn());
    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['claim', 'open']);
    const url = openSpy.mock.calls[0][0];
    expect(url).toContain('destination=21.143,79.087');                       // ZA, not the destination 21.1458,79.0882
    expect(url).not.toContain('21.1458');
    expect(calls('POST', '/api/claims')[0].body).toMatchObject({ zoneId: 'z-A', etaSeconds: 780, vehicleType: 'car' });
    expect(await screen.findByText(/Heading to Demo: Lot A/)).toBeTruthy();
    expect(screen.getByText(/Not a reservation/)).toBeTruthy();
  });
  it.each([[500, 'Internal server error'], [409, 'Zone cannot be claimed: Parking is prohibited here'], [404, 'Unknown zoneId']])('claim failure %i: navigation NOT opened, error shown, retry possible', async (status, error) => {
    backend({ 'POST /api/claims': () => ({ status, body: { error } }) }); go(); demo(); fireEvent.click(await navBtn());
    expect(await screen.findByText(/Navigation was not opened/)).toBeTruthy();
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Heading to/)).toBeNull();
    expect(screen.getByRole('button', { name: /try again — navigate/i })).toBeTruthy();
  });
  it('claim request network failure: navigation NOT opened', async () => {
    backend({ 'POST /api/claims': () => new TypeError('down') }); go(); demo(); fireEvent.click(await navBtn());
    expect(await screen.findByText(/Navigation was not opened/)).toBeTruthy(); expect(openSpy).not.toHaveBeenCalled();
  });
  it('popup blocked: claim stays confirmed and a manual open link is offered', async () => {
    backend(); openSpy.mockImplementation(() => null); go(); demo(); fireEvent.click(await navBtn());
    expect(await screen.findByText(/browser blocked the navigation window/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /open navigation again/i }).getAttribute('href')).toContain('destination=21.143,79.087');
  });
  it('claim uses the same stable client id across reloads', async () => {
    backend(); let r = go(); demo(); fireEvent.click(await navBtn()); await waitFor(() => expect(calls('POST', '/api/claims')).toHaveLength(1));
    const id1 = calls('POST', '/api/claims')[0].body.clientId; r.unmount();
    backend(); go(); demo(); fireEvent.click(await navBtn()); await waitFor(() => expect(calls('POST', '/api/claims')).toHaveLength(1));
    expect(calls('POST', '/api/claims')[0].body.clientId).toBe(id1); expect(id1).toBe(localStorage.getItem('gridlockr.clientId'));
  });
  it('"I\'ve parked" and "Cancel" call the claim endpoints', async () => {
    backend({ 'POST /api/claims/c-1/arrive': () => ({ body: {} }), 'POST /api/claims/c-1/cancel': () => ({ body: {} }) });
    go(); demo(); fireEvent.click(await navBtn()); fireEvent.click(await screen.findByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(calls('POST', '/api/claims/c-1/cancel')).toHaveLength(1));
    fireEvent.click(await navBtn()); fireEvent.click(await screen.findByRole('button', { name: /i've parked/i }));
    await waitFor(() => expect(calls('POST', '/api/claims/c-1/arrive')).toHaveLength(1));
    expect(await screen.findByText(/marked as parked/)).toBeTruthy();
  });
  it('changing destination releases the active claim', async () => {
    backend({ 'POST /api/claims/c-1/cancel': () => ({ body: {} }) });
    go(); demo(); fireEvent.click(await navBtn()); await screen.findByText(/Heading to/);
    fireEvent.click(screen.getByRole('button', { name: /^change$/i }));
    await waitFor(() => expect(calls('POST', '/api/claims/c-1/cancel')).toHaveLength(1));
  });
});

describe('/driver: single controlled recheck', () => {
  async function navigated(over = {}) { backend(over); go(); demo(); fireEvent.click(await navBtn()); await screen.findByText(/Heading to/); }
  it('nothing rechecks automatically: no timers, no polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true }); await navigated(); const n = log.length;
    await act(async () => { vi.advanceTimersByTime(10 * 60 * 1000); }); expect(log.length).toBe(n); vi.useRealTimers();
  });
  it('hidden -> visible triggers exactly ONE recheck per Navigate; a second visibility change does nothing', async () => {
    await navigated(); setVisibility('hidden'); expect(calls('POST', '/api/driver/plan')).toHaveLength(1);
    setVisibility('visible'); await screen.findByText(/Rechecked at/);
    expect(calls('POST', '/api/driver/plan')).toHaveLength(2); expect(calls('GET', '/api/claims/c-1')).toHaveLength(1);
    setVisibility('hidden'); setVisibility('visible'); await act(async () => {}); expect(calls('POST', '/api/driver/plan')).toHaveLength(2);
    expect(screen.getByText(/still the top match/)).toBeTruthy();
  });
  it('recheck never silently switches: different best zone is only OFFERED; no new claim/navigation until user taps', async () => {
    let n = 0; await navigated({ 'POST /api/driver/plan': () => ({ body: ++n === 1 ? planBody() : planBody({ primary: rec(1, ZB, { driving: DRIVING }), alternatives: [rec(2, ZA)] }) }) });
    setVisibility('visible'); expect(await screen.findByText(/A different spot now ranks first/)).toBeTruthy();
    expect(screen.getByText(/You're still heading to Demo: Lot A/)).toBeTruthy();
    expect(calls('POST', '/api/claims')).toHaveLength(1); expect(openSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Heading to Demo: Lot A/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /switch to demo: lane b/i }));
    await waitFor(() => expect(calls('POST', '/api/claims')).toHaveLength(2)); expect(calls('POST', '/api/claims')[1].body.zoneId).toBe('z-B');
    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(2)); expect(openSpy.mock.calls[1][0]).toContain('destination=21.1445,79.0905');
  });
  it('recheck reports an expired claim honestly', async () => {
    await navigated({ 'GET /api/claims/': () => ({ body: claimBody('z-A', { status: 'expired' }) }) });
    setVisibility('visible'); expect(await screen.findByText(/soft claim has expired/)).toBeTruthy();
  });
  it('recheck failure leaves the plan unchanged', async () => {
    let n = 0; await navigated({ 'POST /api/driver/plan': () => (++n === 1 ? { body: planBody() } : new TypeError('down')) });
    setVisibility('visible'); expect(await screen.findByText(/Couldn't recheck just now/)).toBeTruthy(); expect(screen.getByText(/Heading to Demo: Lot A/)).toBeTruthy();
  });
  it('no recheck if the user never pressed Navigate', async () => {
    backend(); go(); demo(); await navBtn(); setVisibility('hidden'); setVisibility('visible'); await act(async () => {});
    expect(calls('POST', '/api/driver/plan')).toHaveLength(1);
  });
});
