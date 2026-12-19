// Quick-pick destinations for the driver page. Coordinates are APPROXIMATE area centres (not addresses).
// Sitabuldi is the dataset's pilot centre; the demo parking data (zones.json) only covers that area,
// so Dharampeth and Sadar will normally report "no verified parking" until zones are added there.
export const PRESETS = [
  { name: 'Sitabuldi', note: 'Pilot area', lat: 21.1458, lng: 79.0882 },
  { name: 'Dharampeth', note: 'Demo preset', lat: 21.1330, lng: 79.0670 },
  { name: 'Sadar', note: 'Demo preset', lat: 21.1625, lng: 79.0835 }
];
