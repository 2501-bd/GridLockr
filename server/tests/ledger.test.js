import test from 'node:test';
import assert from 'node:assert/strict';
import { createClaim, markArrived, cancelClaim, pendingCounts, resetLedger, DEFAULT_TTL_MS } from '../src/services/ledgerService.js';
import { recommend } from '../src/services/recommendationService.js';

const T0 = 1_000_000;
test.beforeEach(() => resetLedger());

test('claims are labelled soft claims, not reservations', () => {
  const { claim } = createClaim({ zoneId: 'z-02', clientId: 'a', now: T0 });
  assert.equal(claim.kind, 'simulated_soft_claim');
  assert.equal(claim.isReservation, false);
});
test('duplicate claim by same client on same zone is not double-counted', () => {
  createClaim({ zoneId: 'z-02', clientId: 'a', now: T0 });
  const again = createClaim({ zoneId: 'z-02', clientId: 'a', now: T0 + 1000 });
  assert.equal(again.duplicate, true);
  assert.deepEqual(pendingCounts(T0 + 1000), { 'z-02': 1 });
});
test('new claim on another zone supersedes the old one', () => {
  createClaim({ zoneId: 'z-02', clientId: 'a', now: T0 });
  createClaim({ zoneId: 'z-03', clientId: 'a', now: T0 + 1 });
  assert.deepEqual(pendingCounts(T0 + 1), { 'z-03': 1 });
});
test('claims expire after the TTL', () => {
  createClaim({ zoneId: 'z-02', clientId: 'a', now: T0 });
  assert.deepEqual(pendingCounts(T0 + DEFAULT_TTL_MS - 1), { 'z-02': 1 });
  assert.deepEqual(pendingCounts(T0 + DEFAULT_TTL_MS), {});
});
test('arrive and cancel remove the claim; second transition is a 409', () => {
  const { claim } = createClaim({ zoneId: 'z-02', clientId: 'a', now: T0 });
  assert.equal(cancelClaim(claim.id, T0 + 1).claim.status, 'cancelled');
  assert.equal(cancelClaim(claim.id, T0 + 2).code, 409);
  const c2 = createClaim({ zoneId: 'z-02', clientId: 'b', now: T0 }).claim;
  assert.equal(markArrived(c2.id, T0 + 1).claim.status, 'arrived');
  assert.deepEqual(pendingCounts(T0 + 2), {});
  assert.equal(markArrived('nope', T0).code, 404);
});
test('pending claims lower effective availability in the recommender', () => {
  const q = { lat: 21.1458, lng: 79.0882, vehicleType: 'car', arrivalHour: 18, limit: 10 };
  const find = (r) => r.recommendations.find((x) => x.zone.id === 'z-02');
  const before = find(recommend(q, new Date(), {}));
  const after = find(recommend(q, new Date(), { 'z-02': 3 }));
  assert.equal(after.estimatedFree, Math.max(0, before.estimatedFree - 3));
  assert.ok(after.score < before.score);
  assert.equal(after.pendingClaims, 3);
});
