import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalDeadline, skipsReset } from '../../src/worker/modules/tasks/rules.ts';

const vn = (iso: string) => Date.parse(iso + '+07:00') / 1000;

test('A2: full wait when it ends before the reset', () => {
  assert.equal(approvalDeadline(vn('2026-12-30T18:00:00'), 60, vn('2026-12-31T05:00:00')), vn('2026-12-30T19:00:00'));
});

test('A2: Done at 04:55, wait 2 h, reset 05:00 -> deadline 04:59:59', () => {
  assert.equal(approvalDeadline(vn('2026-12-31T04:55:00'), 120, vn('2026-12-31T05:00:00')), vn('2026-12-31T04:59:59'));
});

test('A1: held states skip the reset, others do not', () => {
  assert.equal(skipsReset('IN_PROGRESS'), true);
  assert.equal(skipsReset('PENDING'), true);
  assert.equal(skipsReset('APPROVED'), false);
  assert.equal(skipsReset(null), false);
});
