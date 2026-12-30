import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextResetAt } from '../../src/worker/time.ts';

// 18:20 on Wed 30/12/2026 in Vietnam = 11:20 UTC.
const vn = (iso: string) => Date.parse(iso + '+07:00') / 1000;
const NOW = vn('2026-12-30T18:20:00');

test('daily: later today vs tomorrow', () => {
  assert.equal(nextResetAt('20:00', null, NOW), vn('2026-12-30T20:00:00'));
  assert.equal(nextResetAt('05:00', null, NOW), vn('2026-12-31T05:00:00'));
});

test('exactly at the reset time moves to the next cycle', () => {
  assert.equal(nextResetAt('05:00', null, vn('2026-12-31T05:00:00')), vn('2027-01-01T05:00:00'));
});

test('VN midnight boundary: 00:30 VN is still the previous UTC day', () => {
  assert.equal(nextResetAt('05:00', null, vn('2026-12-31T00:30:00')), vn('2026-12-31T05:00:00'));
  assert.equal(nextResetAt('23:59', null, vn('2026-12-30T23:59:30')), vn('2026-12-31T23:59:00'));
});

test('weekly', () => {
  // 30/12/2026 is a Wednesday (3). Sunday 20:00 -> 03/01/2027.
  assert.equal(nextResetAt('20:00', 0, NOW), vn('2027-01-03T20:00:00'));
  // Same weekday, time already passed -> next week.
  assert.equal(nextResetAt('05:00', 3, NOW), vn('2027-01-06T05:00:00'));
  // Same weekday, time still ahead -> today.
  assert.equal(nextResetAt('20:00', 3, NOW), vn('2026-12-30T20:00:00'));
});
