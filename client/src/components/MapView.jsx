import { MapContainer, TileLayer, Marker, Circle, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

// Marker icons are coloured HTML circles (divIcon) - avoids Leaflet's default-image path problems under Vite.
const icon = (cls, text = '') => L.divIcon({ className: '', html: `<div class="pin ${cls}">${text}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });

function ClickHandler({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

export default function MapView({ center, zones, dest, radius, result, selectedId, onSelect, onPick }) {
  const rankById = Object.fromEntries((result?.recommendations ?? []).map((r) => [r.zone.id, r.rank]));
  const kind = (z) => {
    if (rankById[z.id]) return [rankById[z.id] === 1 ? 'rec primary' : 'rec', rankById[z.id]];
    if (z.legality.status === 'verified_prohibited') return ['bad', '×'];
    if (z.legality.status !== 'verified_allowed') return ['unv', '?'];
    return ['ok', ''];
  };
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={16} className="map">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <ClickHandler onPick={onPick} />
      {dest && <><Circle center={[dest.lat, dest.lng]} radius={radius} pathOptions={{ color: '#1d4ed8', weight: 1.5, dashArray: '4 4', fillOpacity: 0.04 }} />
        <Marker position={[dest.lat, dest.lng]} icon={icon('dest', '★')} zIndexOffset={2000} /></>}
      {zones.map((z) => {
        const [cls, text] = kind(z);
        const z0 = selectedId === z.id ? 1500 : rankById[z.id] ? 800 - rankById[z.id] : 0;   // recommended above others, selected on top
        return <Marker key={z.id} position={[z.location.lat, z.location.lng]} icon={icon(`${cls} ${selectedId === z.id ? 'sel' : ''}`, text)} zIndexOffset={z0}
          eventHandlers={{ click: () => onSelect(z.id) }} />;
      })}
    </MapContainer>
  );
}
