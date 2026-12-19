// Pure function: Overpass JSON -> GridLockr "OSM candidate" records. No network, no file I/O.
// Rules: keep ORIGINAL tags and ids untouched; never infer legality; never invent occupancy.
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors, licensed under ODbL 1.0 (https://www.openstreetmap.org/copyright)';

function parseCapacity(raw) {
  if (raw === undefined) return { value: null, source: 'unknown', raw: null };
  const n = /^\d+$/.test(String(raw).trim()) ? parseInt(raw, 10) : null;
  return n ? { value: n, source: 'osm', raw } : { value: null, source: 'unknown', raw }; // unparseable -> unknown, raw kept
}

export function transformOverpass(json, { retrievedAt, bbox = null, query = null } = {}) {
  const features = [], skipped = [];
  for (const el of json.elements ?? []) {
    const tags = el.tags ?? {};
    const isParking = tags.amenity === 'parking' || tags.amenity === 'parking_space';
    if (!isParking) { skipped.push({ osm: `${el.type}/${el.id}`, reason: 'not a parking feature' }); continue; }
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number') { skipped.push({ osm: `${el.type}/${el.id}`, reason: 'no coordinates' }); continue; }
    const capacity = parseCapacity(tags.capacity);
    features.push({
      id: `osm-${el.type}-${el.id}`,
      osm: { type: el.type, id: el.id, version: el.version ?? null, timestamp: el.timestamp ?? null },
      name: tags.name ?? `Unnamed OSM parking (${el.type}/${el.id})`,
      location: { lat, lng },
      featureKind: tags.amenity,                 // 'parking' or 'parking_space'
      parkingTag: tags.parking ?? null,          // surface / multi-storey / street_side ... (raw OSM value)
      accessTag: tags.access ?? null, feeTag: tags.fee ?? null,
      capacity,
      tags,                                      // untouched original OSM tags
      legality: { status: 'unverified', evidence: 'Mapped in OpenStreetMap only; legality not verified on site' },
      provenance: { geometry: 'mapped', capacity: capacity.source === 'osm' ? 'mapped' : 'unknown', occupancy: 'unknown', legality: 'unknown' },
      dataSource: 'OpenStreetMap', retrievedAt
    });
  }
  return {
    meta: {
      source: 'OpenStreetMap via Overpass API', attribution: OSM_ATTRIBUTION, retrievedAt, bbox, query,
      osmDataTimestamp: json.osm3s?.timestamp_osm_base ?? null, generator: json.generator ?? null,
      note: 'Mapped locations only. Not verified legal parking. Contains no occupancy or availability data.',
      counts: { features: features.length, skipped: skipped.length }
    },
    features, skipped
  };
}

export function buildOverpassQuery([s, w, n, e]) {
  const b = `${s},${w},${n},${e}`;
  return `[out:json][timeout:25];\n(\n  nwr["amenity"="parking"](${b});\n  nwr["amenity"="parking_space"](${b});\n);\nout center meta tags;`;
}
