import { env } from 'cloudflare:workers';
import type { FieldErrors, PublicUser, Role } from '../../../shared/contracts';
import { hashPassword, verifyPassword } from './password';

export const SESSION_SECONDS = 30 * 24 * 3600;
const MAX_USERNAME = 64;
const MAX_PASSWORD = 256;   // bounds the PBKDF2 input on a public endpoint
// Hashed once per isolate: lets a login for an unknown username cost the same as a wrong password.
let dummyHash: Promise<string> | null = null;

type Result<T> = { ok: true; value: T } | { ok: false; errors?: FieldErrors; msg?: string };

const now = () => Math.floor(Date.now() / 1000);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function register(body: unknown): Promise<Result<{ username: string }>> {
  const b = (body ?? {}) as Record<string, unknown>;
  const username = str(b.username).trim(), password = str(b.password), confirm = str(b.confirm);
  const e: FieldErrors = {};
  if (!username) e.username = 'Nhập tên đăng nhập.';
  else if (username.length > MAX_USERNAME) e.username = `Tên đăng nhập tối đa ${MAX_USERNAME} ký tự.`;
  if (!password) e.password = 'Nhập mật khẩu.';
  else if (password.length > MAX_PASSWORD) e.password = `Mật khẩu tối đa ${MAX_PASSWORD} ký tự.`;
  if (!confirm) e.confirm = 'Nhập lại mật khẩu.';
  else if (password !== confirm) e.confirm = 'Mật khẩu nhập lại không khớp.';
  if (!e.username && await env.DB.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first()) {
    e.username = 'Tên đăng nhập đã có người dùng.';
  }
  if (Object.keys(e).length) return { ok: false, errors: e };

  try {
    // FR-12: role is never taken from the request; the column default is USER.
    await env.DB.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').bind(username, await hashPassword(password)).run();
  } catch (err) {
    // Two registrations racing for the same name: the UNIQUE (NOCASE) constraint decides.
    if (String(err).includes('UNIQUE')) return { ok: false, errors: { username: 'Tên đăng nhập đã có người dùng.' } };
    throw err;
  }
  return { ok: true, value: { username } };
}

export async function login(body: unknown): Promise<Result<{ user: PublicUser; token: string }>> {
  const b = (body ?? {}) as Record<string, unknown>;
  const username = str(b.username).trim(), password = str(b.password);
  const e: FieldErrors = {};
  if (!username) e.username = 'Nhập tên đăng nhập.';
  if (!password) e.password = 'Nhập mật khẩu.';
  if (Object.keys(e).length) return { ok: false, errors: e };

  const bad = { ok: false as const, msg: 'Tên đăng nhập hoặc mật khẩu không đúng.' };
  if (username.length > MAX_USERNAME || password.length > MAX_PASSWORD) return bad;
  const row = await env.DB.prepare('SELECT id, username, role, password_hash FROM users WHERE username = ?')
    .bind(username).first<PublicUser & { password_hash: string }>();
  if (!row) {
    await verifyPassword(password, await (dummyHash ??= hashPassword('not-a-user')));
    return bad;
  }
  if (!(await verifyPassword(password, row.password_hash))) return bad;

  const token = newToken();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256Hex(token), row.id, now() + SESSION_SECONDS).run();
  return { ok: true, value: { user: { id: row.id, username: row.username, role: row.role }, token } };
}

export async function userFromToken(token: string): Promise<PublicUser | null> {
  if (!token) return null;
  return env.DB.prepare(
    'SELECT u.id, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
  ).bind(await sha256Hex(token), now()).first<{ id: number; username: string; role: Role }>();
}

export async function logout(token: string): Promise<void> {
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
}
