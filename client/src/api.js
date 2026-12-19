
// The only file that talks to the backend.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function request(path, options) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, options);
  } catch {
    throw new Error('Cannot reach the GridLockr server. Please try again.');
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Server error (${res.status})`);
  return body;
}

const get = (path) => request(path);
const post = (path, data) => request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data)
});

export const fetchZones = () => request('/api/parking');
export const fetchRecommendations = (q) => post('/api/parking/recommend', q);
export const createClaim = (data) => post('/api/claims', data);
export const arriveClaim = (id) => post(`/api/claims/${id}/arrive`, {});
export const cancelClaim = (id) => post(`/api/claims/${id}/cancel`, {});
export const planDriver = (data) => post('/api/driver/plan', data);
export const fetchRoute = (from, to) => post('/api/route', { from, to });
export const searchPlaces = (q) => get(`/api/geocode?q=${encodeURIComponent(q)}`);
export const fetchStatus = () => get('/api/status');
export const fetchClaim = (id) => get(`/api/claims/${id}`);
