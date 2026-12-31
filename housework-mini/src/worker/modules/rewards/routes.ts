import { Router, type Response } from 'express';
import { requireRole } from '../../middleware/session';
import { settle } from '../tasks/routes';
import { createReward, deleteReward, listForAdmin, listForMember, redeem } from './service';

type Fail = { status: number; msg?: string; errors?: object };
const sendFail = (res: Response, r: Fail, body: object = {}) =>
  res.status(r.status).json(r.errors ? { errors: r.errors, ...body } : { msg: r.msg, ...body });

// settle() runs resets first, so each current run's reset_at is the task's next reset (BR-19).

export const adminRewardRoutes = Router();
adminRewardRoutes.use(requireRole('ADMIN'));

adminRewardRoutes.get('/', async (_req, res) => {
  await settle();
  res.json(await listForAdmin());
});

adminRewardRoutes.post('/', async (req, res) => {
  const r = await createReward(req.body, await settle());
  if (!r.ok) return void sendFail(res, r);
  res.status(201).json(await listForAdmin());
});

adminRewardRoutes.delete('/:id', async (req, res) => {
  const r = await deleteReward(Number(req.params.id), await settle());
  const body = await listForAdmin();
  if (!r.ok) return void sendFail(res, r, body);
  res.json(body);
});

export const memberRewardRoutes = Router();
memberRewardRoutes.use(requireRole('USER'));

memberRewardRoutes.get('/', async (_req, res) => {
  res.json(await listForMember(res.locals.user, await settle()));
});

// Success and conflict both return the fresh state, so the page shows who got the reward.
memberRewardRoutes.post('/:id/redeem', async (req, res) => {
  const now = await settle();
  const r = await redeem(res.locals.user, Number(req.params.id), req.body, now);
  const body = await listForMember(res.locals.user, now);
  if (!r.ok) return void sendFail(res, r, body);
  res.json(body);
});
