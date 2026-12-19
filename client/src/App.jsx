import { useRoute, navigate } from './router.js';
import Driver from './pages/Driver.jsx';
import Dashboard from './pages/Dashboard.jsx';

export default function App() {
  const route = useRoute();
  if (route === '/dashboard') return <Dashboard />;
  if (route === '/driver') return <Driver />;
  return (
    <div className="driver"><section className="card d-card"><h2>Page not found</h2>
      <button className="btn big" onClick={() => navigate('/driver')}>Go to driver view</button>
      <button className="btn big" onClick={() => navigate('/dashboard')}>Go to dashboard</button></section></div>
  );
}
