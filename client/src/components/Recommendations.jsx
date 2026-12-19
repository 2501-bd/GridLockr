import { Footprints, Ban, HelpCircle } from 'lucide-react';
import { typeLabel } from '../labels.js';

export default function Recommendations({ result, loading, selectedId, onSelect }) {
  if (loading) return <section className="card"><h2>Recommendations</h2><p className="empty">Searching…</p></section>;
  if (!result) return <section className="card"><h2>Recommendations</h2><p className="empty">Choose a destination to see ranked options.</p></section>;
  return (
    <section className="card">
      <h2>Recommendations</h2>
      {result.recommendations.length === 0 && <p className="warnbox">{result.notice}</p>}
      {result.recommendations.map((r) => (
        <button key={r.zone.id} className={`rec ${selectedId === r.zone.id ? 'sel' : ''}`} onClick={() => onSelect(r.zone.id)}>
          <span className="rank">{r.rank}</span>
          <span className="rec-main">
            <strong>{r.zone.name}</strong>
            <span className="chip small">{r.rank === 1 ? 'Primary recommendation' : 'Alternative'}</span>
            <span className="muted">{typeLabel(r.zone.type)}</span>
            <span className="meta"><Footprints size={14} /> ≈ {r.walkM} m walk (estimate) · score {r.score}</span>
            <span className="meta">
              {r.estimatedFree === null ? 'Availability unknown' : `~${r.estimatedFree} free (simulated)`}
              {r.pendingClaims > 0 && ` · ${r.pendingClaims} en route`}
            </span>
          </span>
        </button>
      ))}
      {result.excluded.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary>{result.excluded.length} nearby spot(s) not recommended</summary>
          {result.excluded.map((e) => (
            <button key={e.id} className="excl" onClick={() => onSelect(e.id)}>
              {e.legalityStatus === 'verified_prohibited' ? <Ban size={14} /> : <HelpCircle size={14} />} {e.name} — {e.reason}
            </button>
          ))}
        </details>
      )}
    </section>
  );
}
