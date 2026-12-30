import { Router, type Response } from 'express';
import { requireRole } from '../../middleware/session';
import { nowSec } from '../../time';
import { cancel, createTask, listForAdmin, listForMember, resetDue, take, updateTask } from './service';

type R = { ok: true } | { ok: false; status: number; msg?: string; errors?: object };
const sendFail = (res: Response, r: R & { ok: false }) =>
  res.status(r.status).json(r.errors ? { errors: r.errors } : { msg: r.msg });

// Every task call settles due resets first, so a late or missed cron never shows stale runs.
const settle = async () => { const now = nowSec(); await resetDue(now); return now; };

export const adminTaskRoutes = Router();
adminTaskRoutes.use(requireRole('ADMIN'));

adminTaskRoutes.get('/', async (_req, res) => {
  await settle();
  res.json({ tasks: await listForAdmin() });
});

adminTaskRoutes.post('/', async (req, res) => {
  const r = await createTask(req.body, await settle());
  if (!r.ok) return void sendFail(res, r);
  res.status(201).json({ tasks: await listForAdmin() });
});

adminTaskRoutes.put('/:id', async (req, res) => {
  const r = await updateTask(Number(req.params.id), req.body, await settle());
  if (!r.ok) return void sendFail(res, r);
  res.json({ tasks: await listForAdmin() });
});

export const memberTaskRoutes = Router();
memberTaskRoutes.use(requireRole('USER'));

memberTaskRoutes.get('/', async (_req, res) => {
  await settle();
  res.json({ tasks: await listForMember(res.locals.user) });
});

// Success and conflict both return the fresh list, so a losing device shows who got the task.
memberTaskRoutes.post('/:id/take', async (req, res) => {
  const r = await take(res.locals.user, Number(req.params.id), await settle());
  const tasks = await listForMember(res.locals.user);
  if (!r.ok) return void res.status(r.status).json({ msg: r.msg, tasks });
  res.json({ tasks });
});

memberTaskRoutes.post('/:id/cancel', async (req, res) => {
  const r = await cancel(res.locals.user, Number(req.params.id), await settle());
  const tasks = await listForMember(res.locals.user);
  if (!r.ok) return void res.status(r.status).json({ msg: r.msg, tasks });
  res.json({ tasks });
});
