import type { NextFunction, Request, Response } from 'express';
import type { Role } from '../../shared/contracts';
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

// Role check on the server: calling an Admin API from a Member session is refused.
export const requireRole = (role: Role) => [
  requireUser,
  (_req: Request, res: Response, next: NextFunction) => {
    if (res.locals.user.role !== role) return void res.status(403).json({ msg: 'Bạn không có quyền thực hiện thao tác này.' });
    next();
  },
];
