import { Router } from 'express';
import type { HistoryFilter } from '../../../shared/contracts';
import { requireRole } from '../../middleware/session';
import { members } from '../points/service';
import { settle } from '../tasks/routes';
import { listForAdmin } from '../tasks/service';
import { history } from './service';

export const adminStatsRoutes = Router();
adminStatsRoutes.use(requireRole('ADMIN'));

adminStatsRoutes.get('/overview', async (_req, res) => {
  const now = await settle();
  const [tasks, people, recent] = await Promise.all([listForAdmin(), members(), history('done', 5)]);
  res.json({ now, tasks, members: people, recent: recent.rows });
});

adminStatsRoutes.get('/history', async (req, res) => {
  await settle();
  const filter: HistoryFilter = req.query.status === 'done' || req.query.status === 'undone' ? req.query.status : 'all';
  const n = Number(req.query.limit);
  res.json(await history(filter, Number.isInteger(n) && n > 0 ? Math.min(n, 1000) : 50));
});
