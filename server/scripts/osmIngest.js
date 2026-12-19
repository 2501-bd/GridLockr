// CLI. Two modes:
//   node scripts/osmIngest.js --bbox 21.136,79.078,21.156,79.098        (live Overpass call)
//   node scripts/osmIngest.js --input tests/fixtures/overpass-sample.json (offline, saved response)
// Optional: --output path (default src/data/osm/osm-parking.json), --save-raw (also store raw response)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { transformOverpass, buildOverpassQuery } from '../src/services/osmTransform.js';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const output = opt('output') ?? 'src/data/osm/osm-parking.json';
const input = opt('input'), bboxArg = opt('bbox');
if (!input && !bboxArg) { console.error('Provide --bbox south,west,north,east OR --input <file.json>'); process.exit(1); }

let raw, bbox = null, query = null;
if (input) {
  raw = JSON.parse(readFileSync(input, 'utf8'));
} else {
  bbox = bboxArg.split(',').map(Number);
  if (bbox.length !== 4 || bbox.some(Number.isNaN)) { console.error('bbox must be 4 numbers: south,west,north,east'); process.exit(1); }
  query = buildOverpassQuery(bbox);
  const res = await fetch('https://overpass-api.de/api/interpreter', {   // public server: be gentle, run once, cache the file
    method: 'POST', body: new URLSearchParams({ data: query }),
    headers: { 'User-Agent': `GridLockr-student-project/0.1 (${process.env.OVERPASS_CONTACT || 'set OVERPASS_CONTACT env var to your email'})` },
    signal: AbortSignal.timeout(60000)
  });
  if (!res.ok) { console.error(`Overpass error ${res.status}`); process.exit(2); }
  raw = await res.json();
  if (args.includes('--save-raw')) writeFileSync(output.replace(/\.json$/, '.raw.json'), JSON.stringify(raw, null, 2));
}
const result = transformOverpass(raw, { retrievedAt: new Date().toISOString(), bbox, query });
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(result, null, 2));
console.log(`Wrote ${result.features.length} features (${result.skipped.length} skipped) to ${output}`);
