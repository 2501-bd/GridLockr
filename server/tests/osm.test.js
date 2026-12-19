import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transformOverpass, buildOverpassQuery } from '../src/services/osmTransform.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/overpass-sample.json', import.meta.url), 'utf8'));
const out = transformOverpass(fixture, { retrievedAt: '2026-12-18T10:00:00Z' });

test('keeps parking features with coordinates; skips others with reasons', () => {
  assert.equal(out.features.length, 3);
  assert.deepEqual(out.skipped.map((s) => s.reason).sort(), ['no coordinates', 'not a parking feature']);
});
test('preserves OSM ids and original tags untouched', () => {
  const f = out.features.find((x) => x.id === 'osm-node-1000001');
  assert.deepEqual(f.tags, fixture.elements[0].tags);
  assert.deepEqual(f.osm, { type: 'node', id: 1000001, version: null, timestamp: null });
  assert.equal(out.features.find((x) => x.id === 'osm-way-1000002').location.lat, 21.1470); // way uses center
});
test('capacity: parsed when numeric, unknown (raw kept) otherwise', () => {
  assert.deepEqual(out.features[0].capacity, { value: 20, source: 'osm', raw: '20' });
  assert.deepEqual(out.features[1].capacity, { value: null, source: 'unknown', raw: 'many' });
});
test('never marks legality verified or occupancy known; records source and timestamps', () => {
  for (const f of out.features) {
    assert.equal(f.legality.status, 'unverified');
    assert.equal(f.provenance.occupancy, 'unknown');
    assert.equal(f.retrievedAt, '2026-12-18T10:00:00Z');
    assert.equal(f.dataSource, 'OpenStreetMap');
  }
  assert.match(out.meta.attribution, /OpenStreetMap contributors/);
  assert.equal(out.meta.osmDataTimestamp, '2026-01-01T00:00:00Z');
});
test('query builder embeds the bbox', () => assert.match(buildOverpassQuery([1, 2, 3, 4]), /\(1,2,3,4\)/));
test('CLI works offline from a fixture file', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'pf-')), 'o.json');
  execFileSync('node', ['scripts/osmIngest.js', '--input', 'tests/fixtures/overpass-sample.json', '--output', file], { cwd: new URL('..', import.meta.url) });
  const written = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(written.features.length, 3);
});
