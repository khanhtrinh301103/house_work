import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exemptionWindow, unitOf } from '../../src/worker/modules/rewards/exemptions.ts';
import { nextResetAt } from '../../src/worker/time.ts';

const vn = (iso: string) => Date.parse(iso + '+07:00') / 1000;

test('Scope 5.3: 3 days redeemed 20:00 01/01, tasks reset 05:00 and 08:00', () => {
  const at = vn('2027-01-01T20:00:00');
  const dishes = exemptionWindow(nextResetAt('05:00', null, at), 3, 'DAY');
  const sweep = exemptionWindow(nextResetAt('08:00', null, at), 3, 'DAY');
  assert.deepEqual(dishes, { startsAt: vn('2027-01-02T05:00:00'), endsAt: vn('2027-01-05T05:00:00') });
  assert.deepEqual(sweep, { startsAt: vn('2027-01-02T08:00:00'), endsAt: vn('2027-01-05T08:00:00') });
  // 06:00 on 05/01: dishes already ended, sweeping still exempt for 2 more hours.
  const t = vn('2027-01-05T06:00:00');
  assert.equal(t < dishes.endsAt, false);
  assert.equal(sweep.endsAt - t, 2 * 3600);
});

test('a week is 7 days, n weeks = n x 604800 s', () => {
  assert.equal(exemptionWindow(1000, 2, 'WEEK').endsAt - 1000, 2 * 604_800);
});

test('unit follows the task cycle', () => {
  assert.equal(unitOf(null), 'DAY');
  assert.equal(unitOf(0), 'WEEK');
  assert.equal(unitOf(6), 'WEEK');
});
