// Stable anonymous client id. Persisted in localStorage so a page reload keeps the same id
// (the ledger allows one active claim per id). Falls back to an in-memory id if storage is blocked.
// Not an account and not secret.
const mem = new Map();
const VALID = /^[A-Za-z0-9_-]{8,64}$/;
const make = () => 'web-' + (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`);
export function getClientId(key = 'gridlockr.clientId') {
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && VALID.test(existing)) return existing;
    const id = make();
    window.localStorage.setItem(key, id);
    return id;
  } catch {
    if (!mem.has(key)) mem.set(key, make());
    return mem.get(key);
  }
}
