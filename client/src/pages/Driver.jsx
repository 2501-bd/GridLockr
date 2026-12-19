import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigation, MapPin, Search, Footprints, Car, Bike, RefreshCw, Info, AlertTriangle, ChevronRight, Gauge } from 'lucide-react';
import { planDriver, fetchRoute, searchPlaces, createClaim, arriveClaim, cancelClaim, fetchClaim } from '../api.js';
import { getPosition } from '../geo.js';
import { getClientId } from '../clientId.js';
import Header from '../components/Header.jsx';
import { PRESETS } from '../presets.js';
import { typeLabel, navUrl, fmtClock, fmtDuration, fmtDistance, ageDays, availText } from '../labels.js';

export default function Driver() {
  const clientId = useMemo(() => getClientId(), []);
  const [vehicle, setVehicle] = useState('car');
  const [dest, setDest] = useState(null);                 // {name, lat, lng}
  const [loc, setLoc] = useState({ status: 'idle' });     // idle | locating | ok | failed
  const [plan, setPlan] = useState(null);
  const [planState, setPlanState] = useState('idle');     // idle | loading | error
  const [planError, setPlanError] = useState(null);
  const [chosenId, setChosenId] = useState(null);         // only set by an explicit tap on an alternative
  const [altRoutes, setAltRoutes] = useState({});         // zoneId -> {driving} | {drivingError}
  const [nav, setNav] = useState({ status: 'idle' });     // idle | claiming | error | active | parked
  const [claim, setClaim] = useState(null);
  const [recheck, setRecheck] = useState(null);
  const seq = useRef(0);
  const origin = useRef(null);                            // last known driver position
  const armed = useRef(false);                            // one recheck per Navigate press
  const live = useRef({});                                // latest values for the visibility handler
  live.current = { dest, vehicle, claim, nav };

  // ---- search UI state ----
  const [q, setQ] = useState('');
  const [search, setSearch] = useState({ status: 'idle', results: [], error: null });

  const onSearch = async (e) => {
    e.preventDefault();
    if (q.trim().length < 3) return setSearch({ status: 'error', results: [], error: 'Type at least 3 characters.' });
    setSearch({ status: 'loading', results: [], error: null });
    try {
      const d = await searchPlaces(q.trim());
      setSearch({ status: 'done', results: d.results, error: null });
    } catch (err) { setSearch({ status: 'error', results: [], error: err.message }); }
  };

  // ---- core: locate -> plan. Runs only on an explicit user action (destination pick, vehicle change, retry). ----
  const run = useCallback(async (destination, veh) => {
    const id = ++seq.current;
    setPlan(null); setChosenId(null); setAltRoutes({}); setRecheck(null); setPlanError(null);
    setLoc({ status: 'locating' }); setPlanState('loading');
    const pos = await getPosition();
    if (id !== seq.current) return;
    if (pos.ok) { origin.current = { lat: pos.lat, lng: pos.lng }; setLoc({ status: 'ok' }); }
    else { origin.current = null; setLoc({ status: 'failed', reason: pos.reason, message: pos.message }); }
    try {
      const p = await planDriver({ destination: { lat: destination.lat, lng: destination.lng }, vehicleType: veh, ...(pos.ok ? { origin: origin.current } : {}) });
      if (id !== seq.current) return;
      setPlan(p); setPlanState('idle');
    } catch (err) { if (id === seq.current) { setPlanError(err.message); setPlanState('error'); } }
  }, []);

  const releaseClaim = async () => {                        // best effort: leaving a destination frees the soft claim
    const c = live.current.claim;
    if (c && live.current.nav.status === 'active') { try { await cancelClaim(c.id); } catch { /* may already be expired */ } }
    setClaim(null); setNav({ status: 'idle' }); armed.current = false;
  };
  const pick = async (d) => { await releaseClaim(); setDest(d); run(d, vehicle); };
  const changeVehicle = async (v) => { if (v === vehicle) return; setVehicle(v); if (dest) { await releaseClaim(); run(dest, v); } };
  const reset = async () => { seq.current++; await releaseClaim(); setDest(null); setPlan(null); setPlanState('idle'); setLoc({ status: 'idle' }); setSearch({ status: 'idle', results: [], error: null }); };

  // ---- alternatives: explicit choice only; fetch its drive time on demand ----
  const options = plan ? [plan.primary, ...plan.alternatives].filter(Boolean) : [];
  const shown = options.find((o) => o.zone.id === chosenId) ?? plan?.primary ?? null;
  const choose = async (opt) => {
    setChosenId(opt.zone.id);
    if (!origin.current || opt.driving || opt.drivingError || altRoutes[opt.zone.id]) return;
    try { const r = await fetchRoute(origin.current, opt.zone.location); setAltRoutes((m) => ({ ...m, [opt.zone.id]: { driving: r.route } })); }
    catch (err) { setAltRoutes((m) => ({ ...m, [opt.zone.id]: { drivingError: { message: err.message } } })); }
  };
  const driving = shown ? (shown.driving ?? altRoutes[shown.zone.id]?.driving) : null;
  const drivingError = shown ? (shown.drivingError ?? altRoutes[shown.zone.id]?.drivingError) : null;

  // ---- Navigate: claim FIRST, open navigation only if the backend confirmed it ----
  const onNavigate = async (opt, drv) => {
    setNav({ status: 'claiming' });
    try {
      const d = await createClaim({ zoneId: opt.zone.id, clientId, vehicleType: live.current.vehicle, ...(drv ? { etaSeconds: drv.durationS } : {}) });
      setClaim(d.claim); setNav({ status: 'active', zone: opt.zone }); armed.current = true; setRecheck(null);
      const w = window.open(navUrl(opt.zone), '_blank');
      if (w) { try { w.opener = null; } catch { /* ignore */ } }
      else setNav({ status: 'active', zone: opt.zone, blocked: true });
    } catch (err) {
      setNav({ status: 'error', message: err.message });        // navigation is NOT opened
    }
  };

  // ---- ONE controlled recheck when the tab becomes visible again after external navigation ----
  useEffect(() => {
    const onVisible = async () => {
      if (document.visibilityState !== 'visible' || !armed.current) return;
      armed.current = false;
      const { dest: d, vehicle: v, claim: c } = live.current;
      if (!d || !c) return;
      setRecheck({ status: 'checking' });
      const pos = await getPosition();
      if (pos.ok) origin.current = { lat: pos.lat, lng: pos.lng };
      const [claimRes, planRes] = await Promise.allSettled([
        fetchClaim(c.id),
        planDriver({ destination: { lat: d.lat, lng: d.lng }, vehicleType: v, ...(origin.current ? { origin: origin.current } : {}) })
      ]);
      const claimStatus = claimRes.status === 'fulfilled' ? claimRes.value.claim.status : 'unknown';
      if (planRes.status === 'rejected') return setRecheck({ status: 'failed', at: new Date().toISOString(), claimStatus, message: planRes.reason.message });
      const np = planRes.value;
      const different = np.primary && np.primary.zone.id !== c.zoneId;
      setRecheck({ status: different ? 'different' : 'same', at: new Date().toISOString(), claimStatus, plan: np, current: np.primary });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const switchTo = (rc) => { setPlan(rc.plan); setChosenId(null); setAltRoutes({}); setRecheck(null); onNavigate(rc.plan.primary, rc.plan.primary.driving); };
  const parked = async () => { try { await arriveClaim(claim.id); } catch { /* ignore expired */ } setNav({ status: 'parked', zone: nav.zone }); armed.current = false; };
  const cancel = async () => { try { await cancelClaim(claim.id); } catch { /* ignore expired */ } setClaim(null); setNav({ status: 'idle' }); armed.current = false; };

  const loading = planState === 'loading';
  const busy = loading || nav.status === 'claiming';
  return (
    <div className="driver-shell">
      <Header current="/driver" />
      <div className="driver">

        {!dest && (
          <section className="card d-card" aria-label="Choose destination">
            <h2>Where are you going?</h2>
            <p className="d-sub">We'll find the best legal parking near your destination.</p>
            <form onSubmit={onSearch} className="d-search">
              <div className="field">
                <Search size={18} aria-hidden="true" />
                <input aria-label="Destination" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a place in Nagpur" enterKeyHint="search" autoComplete="off" />
              </div>
              <button className="btn primary big" type="submit" disabled={search.status === 'loading'}>Search</button>
            </form>
            {search.status === 'loading' && <div className="d-status"><span className="spin" aria-hidden="true" /> Searching…</div>}
            {search.status === 'error' && <p className="warnbox" role="alert">{search.error} You can still use the demo destination below.</p>}
            {search.status === 'done' && search.results.length === 0 && <p className="hint">No places found. Try another name.</p>}
            {search.results.length > 0 && (
              <ul className="d-results">
                {search.results.map((r, i) => <li key={i}><button className="d-result" onClick={() => pick(r)}><MapPin size={16} aria-hidden="true" /> <span>{r.name}</span></button></li>)}
              </ul>
            )}
            <div className="d-label">Quick picks</div>
            <div className="presets" role="group" aria-label="Quick picks">
              {PRESETS.map((p, i) => (
                <button key={p.name} className="preset" onClick={() => pick({ name: p.name, lat: p.lat, lng: p.lng })} aria-label={i === 0 ? `Use demo destination: ${p.name} (pilot area)` : undefined}>
                  <strong>{p.name}</strong><span>{p.note}</span>
                </button>
              ))}
            </div>
            <p className="hint">Demo parking data covers the Sitabuldi pilot area. Place search uses OpenStreetMap; your location is requested only after you choose a destination.</p>
          </section>
        )}

        {dest && (
          <section className="card d-card" aria-label="Destination">
            <div className="d-dest">
              <div><span className="muted">Destination</span><strong>{dest.name}</strong></div>
              <button className="btn" onClick={reset}>Change</button>
            </div>
            <div className="seg" role="group" aria-label="Vehicle">
              <button className={vehicle === 'car' ? 'on' : ''} aria-pressed={vehicle === 'car'} onClick={() => changeVehicle('car')}><Car size={16} /> Car</button>
              <button className={vehicle === 'two_wheeler' ? 'on' : ''} aria-pressed={vehicle === 'two_wheeler'} onClick={() => changeVehicle('two_wheeler')}><Bike size={16} /> Two-wheeler</button>
            </div>
            {plan?.arrivalBasis === 'now_plus_driving_eta' && <p className="hint">Arrival time is estimated automatically from your drive time (about {String(plan.arrivalHour).padStart(2, '0')}:00).</p>}
          </section>
        )}

        {loc.status === 'locating' && <div className="d-status" role="status"><span className="spin" aria-hidden="true" /> Getting your location…</div>}
        {loc.status === 'failed' && (
          <div className="warnbox block" role="alert">
            <Info size={16} />
            <div>
              <strong>{loc.message}</strong> Showing a recommendation based on your destination only — no driving time is available. Navigation will use your phone's own location.
              <div className="hint">If you blocked location, re-enable it in your browser's site settings, then try again.</div>
              <button className="btn" onClick={() => run(dest, vehicle)} style={{ marginTop: 8 }}><RefreshCw size={14} /> Try location again</button>
            </div>
          </div>
        )}

        {loading && loc.status !== 'locating' && <div className="d-status" role="status"><span className="spin" aria-hidden="true" /> Finding the best parking…</div>}
        {planState === 'error' && (
          <div className="warnbox block" role="alert"><AlertTriangle size={16} /><div>{planError}<div><button className="btn" onClick={() => run(dest, vehicle)} style={{ marginTop: 8 }}><RefreshCw size={14} /> Retry</button></div></div></div>
        )}

        {plan && !plan.primary && (
          <section className="card d-card" role="status"><h2>No parking found</h2><p className="d-sub">{plan.notice}</p><button className="btn big full" onClick={reset}>Choose another destination</button></section>
        )}

        {plan && shown && (
          <section className="card d-card rec-card" aria-label="Recommended parking">
            <div className="rec-head"><span className="chip">{shown === plan.primary ? 'Best match' : 'Your choice'}</span></div>
            <h2 className="zone-name">{shown.zone.name}</h2>
            <p className="muted" style={{ marginLeft: 16 }}>{typeLabel(shown.zone.type)}</p>
            <dl className="facts">
              <div><dt><Car size={15} /> Drive here</dt>
                <dd>{driving ? <><strong>{fmtDuration(driving.durationS)}</strong> <span>· {fmtDistance(driving.distanceM)} by road</span><em> — {driving.provider}, no live traffic</em></>
                  : drivingError ? <>Driving time unavailable<em> — {drivingError.message}</em></>
                  : plan.hasOrigin ? <>Driving time unavailable</> : <>Unavailable<em> — location not shared</em></>}</dd></div>
              <div><dt><Footprints size={15} /> Walk to destination</dt>
                <dd>≈ {shown.walkM} m<em> — estimate (straight-line × 1.3), not a routed walk</em></dd></div>
              <div><dt><Gauge size={15} /> Availability</dt>
                <dd>{availText(shown)}<em> — simulated baseline, not live{shown.pendingClaims > 0 ? `; ${shown.pendingClaims} driver(s) already heading here` : ''}</em>
                  {shown.estimatedFree !== null && shown.zone.capacity.value > 0 && <span className="meter" aria-hidden="true"><span style={{ width: `${Math.min(100, (shown.estimatedFree / shown.zone.capacity.value) * 100)}%` }} /></span>}</dd></div>
              <div><dt>Confidence</dt>
                <dd>Data reliability {shown.confidence.reliability.toFixed(2)} of 1<em> — {shown.confidence.dataSource}, updated {shown.confidence.ageDays} day(s) ago</em></dd></div>
            </dl>
            {nav.status === 'error' && <p className="warnbox" role="alert">Couldn't confirm your spot ({nav.message}). Navigation was not opened. Please try again.</p>}
            {nav.status !== 'active' && nav.status !== 'parked' && (
              <div className="cta-bar" style={{ marginLeft: 0, marginRight: 0, paddingLeft: 16, paddingRight: 16 }}>
                <button className="btn primary big full" disabled={busy} onClick={() => onNavigate(shown, driving)}>
                  <Navigation size={18} /> {nav.status === 'claiming' ? 'Confirming…' : nav.status === 'error' ? 'Try again — Navigate' : 'Navigate to parking'}
                </button>
              </div>
            )}
            <p className="hint">Pressing Navigate logs a soft claim so the next driver's availability estimate accounts for you. It is not a reservation — nothing is held.</p>
          </section>
        )}

        {nav.status === 'active' && claim && (
          <section className="card d-card active" role="status" aria-label="Navigation started">
            <strong>Heading to {nav.zone.name}</strong>
            <p>Soft claim active until {fmtClock(claim.expiresAt)} ({Math.round(claim.ttlSeconds / 60)} min{driving ? ', based on your drive time plus a buffer' : ', default window'}). Not a reservation.</p>
            {nav.blocked && <p className="warnbox">Your browser blocked the navigation window. Use the button below.</p>}
            <div className="actions">
              <a className="btn big" href={navUrl(nav.zone)} target="_blank" rel="noreferrer"><Navigation size={16} /> Open navigation again</a>
              <button className="btn big" onClick={parked}>I've parked</button>
              <button className="btn big" onClick={cancel}>Cancel</button>
            </div>
          </section>
        )}
        {nav.status === 'parked' && <section className="card d-card" role="status"><strong>Thanks — marked as parked at {nav.zone.name}.</strong><div className="actions"><button className="btn big" onClick={reset}>New trip</button></div></section>}

        {recheck && (
          <section className="card d-card recheck" role="status" aria-label="Recheck">
            {recheck.status === 'checking' && <p>Checking whether anything changed…</p>}
            {recheck.status === 'failed' && <p>Couldn't recheck just now ({recheck.message}). Your plan is unchanged.</p>}
            {(recheck.status === 'same' || recheck.status === 'different') && <>
              <strong>Rechecked at {fmtClock(recheck.at)}</strong>
              {recheck.status === 'same' && <p>{nav.zone?.name ?? 'Your spot'} is still the top match ({availText(recheck.current)}, simulated).</p>}
              {recheck.status === 'different' && <>
                <p>A different spot now ranks first: <strong>{recheck.current.zone.name}</strong> ({availText(recheck.current)}, simulated). You're still heading to {nav.zone?.name}.</p>
                <button className="btn" onClick={() => switchTo(recheck)}>Switch to {recheck.current.zone.name}</button>
              </>}
              {recheck.claimStatus === 'expired' && <p className="hint">Your soft claim has expired. It was never a reservation.</p>}
            </>}
          </section>
        )}

        {plan && plan.alternatives.length > 0 && nav.status !== 'active' && nav.status !== 'parked' && (
          <details className="card d-card alts">
            <summary>Other options ({plan.alternatives.length})</summary>
            {options.filter((o) => o !== shown).map((o) => (
              <button key={o.zone.id} className="alt" onClick={() => choose(o)}>
                <span className="alt-main">
                  <strong>{o.zone.name}</strong>
                  <span className="muted">≈ {o.walkM} m walk (estimate) · {availText(o)}</span>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            ))}
          </details>
        )}
        {plan && plan.arrivalBasis !== 'now_plus_driving_eta' && plan.primary && (
          <p className="hint center">Arrival time assumed to be now{plan.hasOrigin ? ' (driving time to your destination was unavailable)' : ''}.</p>
        )}
      </div>
    </div>
  );
}
