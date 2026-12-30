// PBKDF2-SHA256 through WebCrypto (available in Workers and Node).
// Stored as `pbkdf2-sha256$<iterations>$<salt b64>$<hash b64>` so the cost can change without a migration.
// 100k (the Workers maximum) measured 19–52 ms CPU per login on Workers Free, over its 10 ms limit.
// ponytail: 20k fits Free for a 5-person family app; raise it (old hashes keep verifying) on Workers Paid.
export const ITERATIONS = 20_000;
const PREFIX = 'pbkdf2-sha256';

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string, iterations = ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return [PREFIX, iterations, b64(salt), b64(await derive(password, salt, iterations))].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [prefix, iter, salt, hash] = stored.split('$');
  const iterations = Number(iter);
  if (prefix !== PREFIX || !Number.isInteger(iterations) || iterations <= 0 || !salt || !hash) return false;
  let expected: Uint8Array;
  try { expected = unb64(hash); } catch { return false; }
  const actual = await derive(password, unb64(salt), iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}
