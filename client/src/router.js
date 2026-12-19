// Minimal History-API router (no dependency). Only two real routes; "/" redirects to /driver.
import { useEffect, useState } from 'react';
export const ROUTES = ['/driver', '/dashboard'];
export const normalize = (path) => { const p = (path || '/').replace(/\/+$/, '') || '/'; return ROUTES.includes(p) ? p : p === '/' ? '/driver' : null; };
export function navigate(to) { window.history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')); }
export function useRoute() {
  const [path, setPath] = useState(() => normalize(window.location.pathname));
  useEffect(() => {
    const on = () => setPath(normalize(window.location.pathname));
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return path; // '/driver' | '/dashboard' | null (unknown)
}
