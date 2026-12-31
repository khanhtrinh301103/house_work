import { env } from 'cloudflare:workers';
import type { HistoryFilter, HistoryResponse, HistoryRow } from '../../../shared/contracts';

// One row per finished cycle (task_run) of a task, deleted tasks included.
// Done = the run has an APPROVED claim (at most one, by index one_holder_or_winner).
// Not done = the run was reset, or its task was deleted, without one. A running cycle is not history yet.
export async function history(filter: HistoryFilter, limit: number): Promise<HistoryResponse> {
  const rows = (await env.DB.prepare(
    `SELECT r.id AS runId, coalesce(c.task_name, t.name) AS name, u.username AS member,
            CASE WHEN c.id IS NULL THEN coalesce(r.closed_at, t.deleted_at) ELSE c.resolved_at END AS at,
            CASE WHEN c.id IS NULL THEN NULL ELSE r.points END AS points,
            t.deleted_at IS NOT NULL AS deleted
     FROM task_runs r JOIN tasks t ON t.id = r.task_id
     LEFT JOIN claims c ON c.run_id = r.id AND c.state = 'APPROVED'
     LEFT JOIN users u ON u.id = c.member_id
     WHERE (c.id IS NOT NULL OR r.closed_at IS NOT NULL OR t.deleted_at IS NOT NULL)
       AND (?1 = 'all' OR (?1 = 'done') = (c.id IS NOT NULL))
     ORDER BY at DESC, r.id DESC LIMIT ?2`,
  ).bind(filter, limit + 1).all<Omit<HistoryRow, 'done' | 'deleted'> & { deleted: number }>()).results;
  return {
    rows: rows.slice(0, limit).map((r) => ({ ...r, done: r.member !== null, deleted: !!r.deleted })),
    more: rows.length > limit,
  };
}
