import { env } from 'cloudflare:workers';
import express from 'express';

export const app = express();
app.use(express.json());

// Proves the Worker reaches D1. Real routes live in modules/<name>/routes.ts.
app.get('/api/health', async (_req, res) => {
  const row = await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
  res.json({ ok: row?.ok === 1 });
});
