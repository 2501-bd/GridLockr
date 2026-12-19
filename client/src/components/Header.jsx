import { navigate } from '../router.js';

// One header for both pages so branding and navigation are identical.
export function BrandMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="7" fill="#1d4ed8" />
      <rect x="6" y="6" width="7" height="7" rx="1.5" fill="#fff" />
      <rect x="15" y="6" width="7" height="7" rx="1.5" fill="#fff" opacity=".55" />
      <rect x="6" y="15" width="7" height="7" rx="1.5" fill="#fff" opacity=".55" />
      <rect x="15" y="15" width="7" height="7" rx="1.5" fill="#fff" />
    </svg>
  );
}

export default function Header({ current, label }) {
  const tab = (path, text) => (
    <button className={current === path ? 'on' : ''} aria-current={current === path ? 'page' : undefined} onClick={() => current !== path && navigate(path)}>{text}</button>
  );
  return (
    <header className="topbar">
      <div className="brand"><BrandMark /><h1 className="brand-name">GridLockr</h1></div>
      {label && <span className="page-label">{label}</span>}
      <nav className="tabs" aria-label="Views">{tab('/driver', 'Driver view')}{tab('/dashboard', 'Dashboard')}</nav>
    </header>
  );
}
