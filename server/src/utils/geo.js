// Geographic helpers. Pure functions: no I/O, easy to unit test.
const R = 6371000; // Earth radius in metres
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle (straight-line) distance between two points, in metres. */
export function haversineM(lat1, lng1, lat2, lng2) {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
