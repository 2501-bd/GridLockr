import { RefreshCw } from 'lucide-react';
import { fmtTime } from '../labels.js';

// Everything here comes from GET /api/status (real in-memory ledger state + last routing outcome)
// and the loaded zone list. Nothing is simulated except what the labels already say is simulated.
export default function SystemPanel({ status, error, zones, onRefresh }) {
  const pending = status?.claims.pendingByZone ?? {};
  const rows = Object.entries(pending).sort((a, b) => b[1] - a[1]);
  const total = status?.claims.totalPending ?? 0;
  const nameOf = (id) => zones.find((z) => z.id === id)?.name ?? id;
  return (
    <section className="card" aria-label="System status">
      <h2>System status <button className="btn tiny" onClick={onRefresh} aria-label="Refresh status"><RefreshCw size={12} /></button></h2>
      {error && <p className="warnbox" role="alert">Backend status unavailable: {error}</p>}
      {status && <>
        <table className="kv"><tbody>
          <tr><td>Backend</td><td><span className="status-dot" aria-hidden="true" />Reachable (checked {fmtTime(status.time)})</td></tr>
          <tr><td>Dataset</td><td>{status.dataset.datasetId} — <strong>{status.dataset.status}</strong></td></tr>
          <tr><td>Routing</td><td>{status.routing.provider}: {status.routing.lastOutcome === 'none' ? 'not called yet this run' : status.routing.lastOutcome === 'ok' ? `last call OK (${fmtTime(status.routing.lastAt)})` : `last call FAILED (${status.routing.lastError})`}</td></tr>
          <tr><td>Soft claims</td><td>{total} active · {status.claims.totalCreatedThisRun} created since server start</td></tr>
        </tbody></table>
        <h4>Demand distribution (active soft claims)</h4>
        {rows.length === 0 ? <p className="hint">No active soft claims. Use "Simulate driver claim" on a recommended zone.</p> : (
          <ul className="bars">{rows.map(([id, n]) => (
            <li key={id}><span className="bar-label">{nameOf(id)}</span>
              <span className="bar"><span style={{ width: `${(n / total) * 100}%` }} /></span>
              <span className="bar-n">{n} ({Math.round((n / total) * 100)}%)</span></li>
          ))}</ul>
        )}
        <p className="hint">Soft claims are simulated "heading here" signals, not reservations. Lost on server restart.</p>
      </>}
    </section>
  );
}
