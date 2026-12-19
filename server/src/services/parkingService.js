// Data access layer: loads JSON once and answers spatial queries.
// Later stages can swap the JSON read for a DB or live feed without touching routes.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { haversineM } from '../utils/geo.js';

const load = (f) => JSON.parse(readFileSync(fileURLToPath(new URL(`../data/${f}`, import.meta.url)), 'utf8'));
const dataset = load('zones.json');
const profiles = load('profiles.json');

export const getMeta = () => dataset.meta;
export const getProfiles = () => profiles;
export const getAllZones = () => dataset.zones;
export const getZoneById = (id) => dataset.zones.find((z) => z.id === id) || null;

/** All zones within radiusM of a point (NO legality filtering - the map shows everything), nearest first. */
export function getZonesNear(lat, lng, radiusM) {
  return dataset.zones
    .map((z) => ({ ...z, distanceM: Math.round(haversineM(lat, lng, z.location.lat, z.location.lng)) }))
    .filter((z) => z.distanceM <= radiusM)
    .sort((a, b) => a.distanceM - b.distanceM);
}
