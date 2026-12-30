import { Router, type Response } from 'express';
import { COOKIE, requireUser, sessionToken } from '../../middleware/session';
import { login, logout, register, SESSION_SECONDS } from './service';

export const authRoutes = Router();

const cookie = (res: Response, value: string, maxAge: number) =>
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`);

authRoutes.post('/register', async (req, res) => {
  const r = await register(req.body);
  if (!r.ok) return void res.status(400).json({ errors: r.errors });
  res.status(201).json(r.value);
});

authRoutes.post('/login', async (req, res) => {
  const r = await login(req.body);
  if (!r.ok) return void res.status(r.errors ? 400 : 401).json(r.errors ? { errors: r.errors } : { msg: r.msg });
  cookie(res, r.value.token, SESSION_SECONDS);
  res.json({ user: r.value.user });
});

authRoutes.post('/logout', async (req, res) => {
  await logout(sessionToken(req));
  cookie(res, '', 0);
  res.status(204).end();
});

authRoutes.get('/me', requireUser, (_req, res) => {
  res.json({ user: res.locals.user });
});
