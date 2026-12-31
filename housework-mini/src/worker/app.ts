import { env } from 'cloudflare:workers';
import express, { type NextFunction, type Request, type Response } from 'express';
import { authRoutes } from './modules/auth/routes';
import { adminMemberRoutes, memberPointsRoutes } from './modules/points/routes';
import { adminRewardRoutes, memberRewardRoutes } from './modules/rewards/routes';
import { adminStatsRoutes } from './modules/stats/routes';
import { adminApprovalRoutes, adminTaskRoutes, memberMineRoutes, memberTaskRoutes } from './modules/tasks/routes';

export const app = express();
app.use(express.json({ limit: '16kb' }));

// Proves the Worker reaches D1.
app.get('/api/health', async (_req, res) => {
  const row = await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
  res.json({ ok: row?.ok === 1 });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin/tasks', adminTaskRoutes);
app.use('/api/admin/approvals', adminApprovalRoutes);
app.use('/api/admin/rewards', adminRewardRoutes);
app.use('/api/admin', adminStatsRoutes);
app.use('/api/admin', adminMemberRoutes);
app.use('/api/member/points', memberPointsRoutes);
app.use('/api/member/tasks', memberTaskRoutes);
app.use('/api/member/rewards', memberRewardRoutes);
app.use('/api/member', memberMineRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ msg: 'Không tìm thấy.' });
});

// Express 5 forwards rejected async handlers here. Details go to the log, never to the client.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ msg: 'Có lỗi ở máy chủ. Hãy thử lại.' });
});
