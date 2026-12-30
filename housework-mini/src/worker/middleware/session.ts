import type { NextFunction, Request, Response } from 'express';
import { userFromToken } from '../modules/auth/service';

export const COOKIE = 'hw_session';

export function sessionToken(req: Request): string {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return '';
}

// Puts the signed-in user in res.locals.user; every role-specific API sits behind this.
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const user = await userFromToken(sessionToken(req));
  if (!user) return void res.status(401).json({ msg: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.' });
  res.locals.user = user;
  next();
}
