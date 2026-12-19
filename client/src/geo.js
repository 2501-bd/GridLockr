// Browser geolocation with explicit failure reasons. Never throws; always resolves.
const MESSAGES = {
  denied: 'Location permission was denied.',
  unavailable: 'Your device could not determine its location.',
  timeout: 'Getting your location took too long.',
  unsupported: 'This browser does not support location.',
  insecure: 'Location needs a secure (HTTPS or localhost) page.'
};
export const geoMessage = (reason) => MESSAGES[reason] ?? 'Location is unavailable.';
export function getPosition({ timeoutMs = 10000 } = {}) {
  return new Promise((resolve) => {
    const fail = (reason) => resolve({ ok: false, reason, message: geoMessage(reason) });
    if (typeof window !== 'undefined' && window.isSecureContext === false) return fail('insecure');
    if (!navigator.geolocation) return fail('unsupported');
    try {
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ ok: true, lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: Math.round(p.coords.accuracy) }),
        (e) => fail(e?.code === 1 ? 'denied' : e?.code === 3 ? 'timeout' : 'unavailable'),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 }
      );
    } catch { fail('unavailable'); }
  });
}
