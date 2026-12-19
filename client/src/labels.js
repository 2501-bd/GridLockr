// Human-readable labels for the data-status values the backend sends.
export const LEGALITY = {
  verified_allowed: { text: 'Legal status: marked allowed', cls: 'ok' },
  unverified: { text: 'Legality NOT verified', cls: 'warn' },
  verified_prohibited: { text: 'Parking prohibited', cls: 'bad' }
};
export const PROVENANCE = { simulated: 'Simulated', mapped: 'Mapped (OSM)', curated: 'Curated', reported: 'User-reported', unknown: 'Unknown' };
export const typeLabel = (t) => t.replace(/_/g, ' ');
export const fmtTime = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
// Navigation target is ALWAYS the parking zone's coordinates (never the driver's original destination).
export const navUrl = (z) => `https://www.google.com/maps/dir/?api=1&destination=${z.location.lat},${z.location.lng}&travelmode=driving`;
export const fmtClock = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const fmtDuration = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
export const fmtDistance = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
export const ageDays = (iso, now = Date.now()) => Math.max(0, Math.round((now - new Date(iso)) / 86400000));
export const availText = (rec) => rec.estimatedFree === null
  ? 'Availability unknown (no capacity/occupancy data)'
  : `~${rec.estimatedFree} of ${rec.zone.capacity.value} spaces estimated free`;
