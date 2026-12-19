// Map key + REAL counts of zones per legality class (computed from the loaded zone list).
export default function Legend({ zones, overlay = false }) {
  const n = (f) => zones.filter(f).length;
  const rows = [
    ['rec', '1', 'Recommended now (rank shown; always an allowed zone)', null],
    ['ok', '', 'Marked allowed (blue unless currently recommended)', n((z) => z.legality.status === 'verified_allowed')],
    ['unv', '?', 'Legality NOT verified (never recommended)', n((z) => z.legality.status === 'unverified')],
    ['bad', '×', 'Parking prohibited (never recommended)', n((z) => z.legality.status === 'verified_prohibited')],
    ['dest', '★', 'Destination', null]
  ];
  return (
    <section className={`card${overlay ? ' legend-overlay' : ''}`} aria-label="Map legend">
      <h2>Map legend</h2>
      <ul className="legend">{rows.map(([cls, t, label, count]) => (
        <li key={cls}><span className={`pin small ${cls}`}>{t}</span> {label}{count !== null && <em> — {count} zone(s) in dataset</em>}</li>
      ))}</ul>
      <p className="hint">Legal status values come from the dataset; in the demo seed they are assumptions, not site-verified.</p>
    </section>
  );
}
