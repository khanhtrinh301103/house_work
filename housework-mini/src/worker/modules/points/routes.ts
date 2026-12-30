import { Router } from 'express';
import { requireRole } from '../../middleware/session';
import { nowSec } from '../../time';
import { autoApproveDue } from '../tasks/service';
import { completedOf, members, pointsOf, transfer } from './service';

// Settle auto-approvals first so balances include every credit that is already due.
const settle = async () => { const now = nowSec(); await autoApproveDue(now); return now; };

export const memberPointsRoutes = Router();
memberPointsRoutes.use(requireRole('USER'));
memberPointsRoutes.get('/', async (_req, res) => {
  await settle();
  res.json(await pointsOf(res.locals.user.id));   // only the caller's own ledger
});

export const adminMemberRoutes = Router();
adminMemberRoutes.use(requireRole('ADMIN'));

adminMemberRoutes.get('/members', async (_req, res) => {
  await settle();
  res.json({ members: await members() });
});

adminMemberRoutes.get('/members/:id/history', async (req, res) => {
  await settle();
  res.json({ rows: await completedOf(Number(req.params.id)) });
});

adminMemberRoutes.post('/transfers', async (req, res) => {
  const r = await transfer(res.locals.user, req.body, await settle());
  if (!r.ok) return void res.status(r.status).json(r.errors ? { errors: r.errors } : { msg: r.msg });
  res.json({ members: await members() });
});
