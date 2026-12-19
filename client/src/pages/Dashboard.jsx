import { useEffect, useState, useCallback, useRef } from 'react';
import MapView from '../components/MapView.jsx';
import Controls from '../components/Controls.jsx';
import Recommendations from '../components/Recommendations.jsx';
import ZoneDetails from '../components/ZoneDetails.jsx';
import SystemPanel from '../components/SystemPanel.jsx';
import Legend from '../components/Legend.jsx';
import Header from '../components/Header.jsx';
import { fetchZones, fetchRecommendations, fetchStatus, createClaim, arriveClaim, cancelClaim } from '../api.js';
import { getClientId } from '../clientId.js';

// Separate id from the driver page so using both in one browser doesn't supersede each other's claim.
const DASH_CLIENT_ID = () => getClientId('gridlockr.dashboardClientId');

export default function Dashboard() {
  const [meta, setMeta] = useState(null);
  const [zones, setZones] = useState([]);
  const [dest, setDest] = useState(null);
  const [vehicle, setVehicle] = useState('car');
  const [hour, setHour] = useState(new Date().getHours());
  const [radius, setRadius] = useState(800);
  const [result, setResult] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [claim, setClaim] = useState(null);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const seq = useRef(0); // ignore out-of-order responses

  const loadStatus = useCallback(() => fetchStatus().then((s) => { setStatus(s); setStatusError(null); }).catch((e) => setStatusError(e.message)), []);
  useEffect(() => { fetchZones().then((d) => { setMeta(d.meta); setZones(d.zones); }).catch((e) => setError(e.message)); loadStatus(); }, [loadStatus]);

  const search = useCallback(async () => {
    if (!dest) return;
    const id = ++seq.current;
    setLoading(true); setError(null);
    try {
      const r = await fetchRecommendations({ lat: dest.lat, lng: dest.lng, vehicleType: vehicle, arrivalHour: hour, radiusM: radius, limit: 3 });
      if (id === seq.current) setResult(r);
    } catch (e) { if (id === seq.current) setError(e.message); }
    finally { if (id === seq.current) setLoading(false); }
  }, [dest, vehicle, hour, radius]);
  useEffect(() => { search(); }, [search]);

  const guard = async (fn) => { setBusy(true); setError(null); try { await fn(); await Promise.all([search(), loadStatus()]); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const onClaim = (zoneId) => guard(async () => { const d = await createClaim({ zoneId, clientId: DASH_CLIENT_ID(), vehicleType: vehicle }); setClaim(d.claim); });
  const onArrive = () => guard(async () => { const d = await arriveClaim(claim.id); setClaim(d.claim); });
  const onCancel = () => guard(async () => { const d = await cancelClaim(claim.id); setClaim(d.claim); });

  const zone = zones.find((z) => z.id === selectedId) || null;
  const rec = result?.recommendations.find((r) => r.zone.id === selectedId) || null;
  const excl = result?.excluded.find((e) => e.id === selectedId) || null;
  const center = meta?.pilotCenter ?? { lat: 21.1458, lng: 79.0882 };

  return (
    <div className="app">
      <Header current="/dashboard" />
      {error && <div className="banner err" role="alert">{error}</div>}
      <main>
        <aside>
          <Controls vehicle={vehicle} setVehicle={setVehicle} hour={hour} setHour={setHour} radius={radius} setRadius={setRadius}
            onCenter={() => setDest(center)} hasDest={!!dest} />
          <Recommendations result={result} loading={loading} selectedId={selectedId} onSelect={setSelectedId} />
          <ZoneDetails zone={zone} rec={rec} weights={result?.weights} excludedReason={excl?.reason} claim={claim} onClaim={onClaim} onArrive={onArrive} onCancel={onCancel} busy={busy} />
          <SystemPanel status={status} error={statusError} zones={zones} onRefresh={loadStatus} />
          {meta && <p className="foot">Dataset: {meta.datasetId} · updated {new Date(meta.lastUpdated).toLocaleDateString()}</p>}
        </aside>
        <div className="map-wrap">
          <MapView center={center} zones={zones} dest={dest} radius={radius} result={result} selectedId={selectedId}
            onSelect={setSelectedId} onPick={(lat, lng) => setDest({ lat, lng })} />
          <Legend zones={zones} overlay />
        </div>
      </main>
    </div>
  );
}
