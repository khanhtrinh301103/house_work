import { env } from 'cloudflare:workers';
import type { CompletedRow, MemberSummary, PointsResponse, PublicUser, TransferErrors, TransferInput } from '../../../shared/contracts';

// Balances are never stored: the view point_ledger sums approved claims, transfers and redemptions (BR-05).

export async function pointsOf(memberId: number): Promise<PointsResponse> {
  const history = (await env.DB.prepare(
    `SELECT l.kind, l.delta, l.event_at AS at,
            CASE l.kind WHEN 'EARN' THEN c.task_name WHEN 'REDEEM' THEN 'Đổi thưởng' ELSE 'Admin điều chuyển điểm' END AS title
     FROM point_ledger l LEFT JOIN claims c ON l.kind = 'EARN' AND c.id = l.source_id
     WHERE l.member_id = ? ORDER BY l.event_at DESC, l.source_id DESC, l.kind`,   // same second: later row first
  ).bind(memberId).all<PointsResponse['history'][number]>()).results;
  return { balance: history.reduce((s, x) => s + x.delta, 0), history };
}

export async function members(): Promise<MemberSummary[]> {
  return (await env.DB.prepare(
    `SELECT u.id, u.username,
            (SELECT coalesce(sum(delta), 0) FROM point_ledger WHERE member_id = u.id) AS balance,
            (SELECT count(*) FROM claims WHERE member_id = u.id AND state = 'APPROVED') AS done
     FROM users u WHERE u.role = 'USER' ORDER BY u.id`,
  ).all<MemberSummary>()).results;
}

export async function completedOf(memberId: number): Promise<CompletedRow[]> {
  return (await env.DB.prepare(
    `SELECT c.id AS claimId, c.task_name AS name, c.resolved_at AS at, r.points
     FROM claims c JOIN task_runs r ON r.id = c.run_id
     WHERE c.member_id = ? AND c.state = 'APPROVED' ORDER BY c.resolved_at DESC`,
  ).bind(memberId).all<CompletedRow>()).results;
}

type Result = { ok: true } | { ok: false; status: number; msg?: string; errors?: TransferErrors };
const posInt = (v: unknown) => /^\d+$/.test(String(v ?? '').trim()) && +String(v) > 0 && +String(v) <= 1_000_000;

// FR-05 / BR-05: one row = the same amount out of one member and into another; the sender may go negative.
export async function transfer(admin: PublicUser, body: unknown, now: number): Promise<Result> {
  const f = (body ?? {}) as Partial<TransferInput>;
  const ids = (await members()).map((m) => String(m.id));
  const e: TransferErrors = {};
  if (!ids.includes(String(f.from))) e.from = 'Chọn thành viên bị trừ điểm.';
  if (!ids.includes(String(f.to))) e.to = 'Chọn thành viên nhận điểm.';
  if (!e.from && !e.to && String(f.from) === String(f.to)) e.to = 'Người nhận phải khác người bị trừ.';
  if (!posInt(f.amount)) e.amount = 'Nhập số nguyên lớn hơn 0.';
  if (Object.keys(e).length) return { ok: false, status: 400, errors: e };
  const requestId = String(f.requestId ?? '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(requestId)) return { ok: false, status: 400, msg: 'Yêu cầu không hợp lệ. Hãy thử lại.' };

  try {
    await env.DB.prepare('INSERT INTO point_transfers (request_id, from_id, to_id, admin_id, amount, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(requestId, +f.from!, +f.to!, admin.id, +f.amount!, now).run();
  } catch (err) {
    if (!String(err).includes('UNIQUE')) throw err;
    // Resent request (double click, retry after a lost response): already applied once, never twice.
    const prev = await env.DB.prepare('SELECT from_id, to_id, amount FROM point_transfers WHERE request_id = ?')
      .bind(requestId).first<{ from_id: number; to_id: number; amount: number }>();
    if (!prev || prev.from_id !== +f.from! || prev.to_id !== +f.to! || prev.amount !== +f.amount!) {
      return { ok: false, status: 409, msg: 'Yêu cầu này đã được dùng cho một lần chuyển khác.' };
    }
  }
  return { ok: true };
}
