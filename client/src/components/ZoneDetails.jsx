import { Clock, ShieldAlert } from 'lucide-react';
import { LEGALITY, PROVENANCE, typeLabel, fmtTime, ageDays } from '../labels.js';

const FACTOR_LABELS = { distance: 'Distance', availability: 'Availability', suitability: 'Suitability', reliability: 'Reliability' };
const r2 = (x) => Math.round(x * 100) / 100;

// Factor values (0-1) and weights are exactly what the engine returned; contribution = weight x factor (shown, not re-scored).
function FactorTable({ rec, weights }) {
  if (!weights) return null;
  const rows = Object.keys(FACTOR_LABELS).map((k) => ({ k, f: rec.factors[k], w: weights[k], c: r2(weights[k] * rec.factors[k]) }));
  return (
    <table className="kv factors"><thead><tr><th>Factor</th><th>Value</th><th>Weight</th><th>Contribution</th></tr></thead><tbody>
      {rows.map((x) => (
        <tr key={x.k}><td>{FACTOR_LABELS[x.k]}</td><td>{x.f.toFixed(2)}</td><td>{x.w}</td>
          <td><span className="bar inline"><span style={{ width: `${Math.min(100, x.c / 0.35 * 100)}%` }} /></span> {x.c.toFixed(2)}</td></tr>
      ))}
      <tr className="total"><td colSpan="3"><strong>Score (engine output)</strong></td><td><strong>{rec.score.toFixed(2)}</strong></td></tr>
    </tbody></table>
  );
}

export default function ZoneDetails({ zone, rec, weights, excludedReason, claim, onClaim, onArrive, onCancel, busy }) {
  if (!zone) return <section className="card"><h2>Zone details</h2><p className="empty">Select a marker on the map or a recommendation.</p></section>;
  const leg = LEGALITY[zone.legality.status];
  const myClaimHere = claim && claim.zoneId === zone.id && claim.status === 'pending';
  return (
    <section className="card">
      <h2>Zone details</h2>
      <h3>{zone.name}</h3>
      <span className={`badge ${leg.cls}`}>{leg.text}</span>
      <p className="muted" style={{ marginTop: 6 }}>Evidence: {zone.legality.evidence}</p>
      {excludedReason && <p className="warnbox"><ShieldAlert size={14} /> Not recommended: {excludedReason}</p>}
      <table className="kv"><tbody>
        <tr><td>Type</td><td>{typeLabel(zone.type)}</td></tr>
        <tr><td>Vehicles</td><td>{zone.vehicleTypes.join(', ').replace(/_/g, ' ')}</td></tr>
        <tr><td>Capacity</td><td>{zone.capacity.value ?? 'Unknown'} <em>({PROVENANCE[zone.provenance.capacity]})</em></td></tr>
        <tr><td>Est. availability</td><td>{rec && rec.estimatedFree !== null ? `~${rec.estimatedFree} free` : 'Not available'} <em>({PROVENANCE[zone.provenance.occupancy]} — not live)</em></td></tr>
        <tr><td>Pending arrivals</td><td>{rec ? `${rec.pendingClaims} soft claim(s)` : 'Shown for ranked zones'}</td></tr>
        <tr><td>Data source</td><td>{zone.dataSource}</td></tr>
        <tr><td>Reliability</td><td>{rec ? `${rec.factors.reliability.toFixed(2)} of 1` : 'Shown for ranked zones'}</td></tr>
        <tr><td><Clock size={13} /> Freshness</td><td>{fmtTime(zone.lastUpdated)} <em>({ageDays(zone.lastUpdated)} day(s) ago)</em></td></tr>
      </tbody></table>
      {rec && <>
        <h4>Score breakdown (rank {rec.rank}{rec.rank === 1 ? ' — primary' : ' — alternative'})</h4>
        <FactorTable rec={rec} weights={weights} />
        <details className="why"><summary>Why this rank</summary><ul>{rec.explanation.map((t, i) => <li key={i}>{t}</li>)}</ul></details>
        <div className="actions">
          {!myClaimHere && <button className="btn primary" disabled={busy} onClick={() => onClaim(zone.id)}>Simulate driver claim</button>}
          {myClaimHere && <><button className="btn" disabled={busy} onClick={onArrive}>Simulate "parked"</button><button className="btn" disabled={busy} onClick={onCancel}>Cancel claim</button></>}
        </div>
        <p className="hint">Dashboard claims are simulations for judging; the real navigation flow is on /driver.</p>
      </>}
      {myClaimHere && <p className="hint">Soft claim only — nothing is reserved. Expires {fmtTime(claim.expiresAt)}.</p>}
    </section>
  );
}
