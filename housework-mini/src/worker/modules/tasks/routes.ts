import { Router, type Response } from 'express';
import { requireRole } from '../../middleware/session';
import { nowSec } from '../../time';
import {
  approve, autoApproveDue, cancel, createTask, decline, deleteTask, dismissFeedback, feedback, listForAdmin, listForMember,
  listMine, listPending, reportDone, resetDue, take, updateTask,
} from './service';

type R = { ok: true } | { ok: false; status: number; msg?: string; errors?: object };
const sendFail = (res: Response, r: R & { ok: false }) =>
  res.status(r.status).json(r.errors ? { errors: r.errors } : { msg: r.msg });

// Every call settles due events first, in time order: auto-approvals (deadline < reset) before resets.
// A late or missed cron never shows stale state or lets a click win after its deadline.
export const settle = async () => { const now = nowSec(); await autoApproveDue(now); await resetDue(now); return now; };

/* ---------- Admin ---------- */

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

adminTaskRoutes.delete('/:id', async (req, res) => {
  const r = await deleteTask(Number(req.params.id), await settle());
  const tasks = await listForAdmin();
  if (!r.ok) return void res.status(r.status).json({ msg: r.msg, tasks });
  res.json({ tasks });
});

export const adminApprovalRoutes = Router();
adminApprovalRoutes.use(requireRole('ADMIN'));

adminApprovalRoutes.get('/', async (_req, res) => {
  const now = await settle();
  res.json({ now, tasks: await listPending() });
});

for (const [verb, fn] of [['approve', approve], ['decline', decline]] as const) {
  adminApprovalRoutes.post(`/:claimId/${verb}`, async (req, res) => {
    const now = await settle();
    const r = await fn(res.locals.user, Number(req.params.claimId), now);
    const tasks = await listPending();
    if (!r.ok) return void res.status(r.status).json({ msg: r.msg, now, tasks });
    res.json({ now, tasks, result: r.value });
  });
}

/* ---------- Member ---------- */

export const memberTaskRoutes = Router();
memberTaskRoutes.use(requireRole('USER'));

const memberList = async (res: Response, now: number) => ({
  tasks: await listForMember(res.locals.user, now), feedback: await feedback(res.locals.user),
});

memberTaskRoutes.get('/', async (_req, res) => {
  res.json(await memberList(res, await settle()));
});

// Success and conflict both return the fresh list, so a losing device shows who got the task.
for (const [verb, fn] of [['take', take], ['cancel', cancel], ['done', reportDone]] as const) {
  memberTaskRoutes.post(`/:id/${verb}`, async (req, res) => {
    const now = await settle();
    const r = await fn(res.locals.user, Number(req.params.id), now);
    const body = await memberList(res, now);
    if (!r.ok) return void res.status(r.status).json({ msg: r.msg, ...body });
    res.json(body);
  });
}

export const memberMineRoutes = Router();
memberMineRoutes.use(requireRole('USER'));

memberMineRoutes.get('/mine', async (_req, res) => {
  res.json(await listMine(res.locals.user, await settle()));
});

memberMineRoutes.post('/feedback/:claimId/dismiss', async (req, res) => {
  const now = nowSec();
  await dismissFeedback(res.locals.user, Number(req.params.claimId), now);
  res.json(await memberList(res, now));
});
