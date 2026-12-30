import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../../src/worker/modules/auth/password.ts';

test('hash and verify', async () => {
  const stored = await hashPassword('mật khẩu 123', 1000);
  assert.match(stored, /^pbkdf2-sha256\$1000\$[^$]+\$[^$]+$/);
  assert.ok(!stored.includes('mật khẩu'));
  assert.equal(await verifyPassword('mật khẩu 123', stored), true);
  assert.equal(await verifyPassword('mật khẩu 124', stored), false);
});

test('two hashes of the same password differ (random salt)', async () => {
  assert.notEqual(await hashPassword('x', 1000), await hashPassword('x', 1000));
});

test('tampered or malformed hashes are rejected', async () => {
  const stored = await hashPassword('x', 1000);
  const [p, i, s, h] = stored.split('$');
  assert.equal(await verifyPassword('x', [p, i, s, h.slice(0, -4) + 'AAA='].join('$')), false);
  assert.equal(await verifyPassword('x', [p, '999', s, h].join('$')), false);
  assert.equal(await verifyPassword('x', 'garbage'), false);
  assert.equal(await verifyPassword('x', 'pbkdf2-sha256$abc$x$y'), false);
});
