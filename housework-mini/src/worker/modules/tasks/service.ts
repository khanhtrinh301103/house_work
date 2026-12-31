import { env } from 'cloudflare:workers';
import type { AdminTask, Feedback, MemberTask, MineResponse, PendingItem, PublicUser, TaskErrors, TaskInput, TaskStatus } from '../../../shared/contracts';
import { cycleMinutes, nextResetAt } from '../../time';
import { approvalDeadline, skipsReset } from './rules';

type Fail = { ok: false; status: number; msg?: string; errors?: TaskErrors };
type Result<T = undefined> = { ok: true; value: T } | Fail;
const fail = (status: number, msg?: string, errors?: TaskErrors): Fail => ({ ok: false, status, msg, errors });

/* ---------- reading ---------- */

interface Row {
  id: number; name: string; min_points: number; max_points: number; reset_time: string; reset_weekday: number | null;
  wait_minutes: number; run_id: number; points: number; reset_at: number;
  claim_id: number | null; state: string | null; member_id: number | null; holder: string | null; taken_at: number | null;
}
// Current run of every task not deleted + its active claim (at most one, by index one_holder_or_winner).
const CURRENT = `
  SELECT t.id, t.name, t.min_points, t.max_points, t.reset_time, t.reset_weekday, t.wait_minutes,
         r.id AS run_id, r.points, r.reset_at,
         c.id AS claim_id, c.state, c.member_id, u.username AS holder, c.taken_at
  FROM tasks t
  JOIN task_runs r ON r.task_id = t.id AND r.closed_at IS NULL AND t.deleted_at IS NULL
  LEFT JOIN claims c ON c.run_id = r.id AND c.state IN ('IN_PROGRESS','PENDING','APPROVED')
  LEFT JOIN users u ON u.id = c.member_id`;

const STATUS: Record<string, TaskStatus> = { IN_PROGRESS: 'in_progress', PENDING: 'pending', APPROVED: 'completed' };
const statusOf = (r: Row): TaskStatus => (r.state ? STATUS[r.state] : 'available');

async function rows(where = '', ...bind: unknown[]): Promise<Row[]> {
  return (await env.DB.prepare(`${CURRENT} ${where} ORDER BY t.id`).bind(...bind).all<Row>()).results;
}

// Rewards nobody has redeemed: they go away together with a task they offer.
const OPEN_REWARDS = `SELECT rt.reward_id, rt.task_id FROM reward_tasks rt JOIN rewards w ON w.id = rt.reward_id
  WHERE w.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM redemptions WHERE reward_id = w.id)`;

export async function listForAdmin(): Promise<AdminTask[]> {
  const open = (await env.DB.prepare(OPEN_REWARDS).all<{ task_id: number }>()).results;
  return (await rows()).map((r) => ({
    id: r.id, name: r.name, points: r.points, min: r.min_points, max: r.max_points,
    resetTime: r.reset_time, resetWeekday: r.reset_weekday, waitMinutes: r.wait_minutes,
    status: statusOf(r), holder: r.holder, nextReset: r.reset_at,
    openRewards: open.filter((o) => o.task_id === r.id).length,
  }));
}

// The member's own exemptions active at `now`, by task (BR-08).
async function exemptions(me: PublicUser, now: number): Promise<Map<number, { from: number; to: number }>> {
  const list = (await env.DB.prepare(
    `SELECT x.task_id, x.starts_at, x.ends_at FROM redemption_tasks x JOIN redemptions d ON d.id = x.redemption_id
     WHERE d.member_id = ? AND x.starts_at <= ? AND ? < x.ends_at`,
  ).bind(me.id, now, now).all<{ task_id: number; starts_at: number; ends_at: number }>()).results;
  return new Map(list.map((x) => [x.task_id, { from: x.starts_at, to: x.ends_at }]));
}

export async function listForMember(me: PublicUser, now: number): Promise<MemberTask[]> {
  const exempt = await exemptions(me, now);
  // Built field by field: points, min_points and max_points must never reach a Member (BR-02).
  return (await rows()).map((r) => ({
    id: r.id, name: r.name, status: statusOf(r), holder: r.holder,
    mine: r.member_id === me.id, takenAt: r.member_id === me.id ? r.taken_at : null, nextReset: r.reset_at,
    exempt: exempt.get(r.id) ?? null,
  }));
}

/* ---------- admin: create / edit ---------- */

const posInt = (v: unknown) => /^\d+$/.test(String(v ?? '').trim()) && +String(v) > 0 && +String(v) <= 1_000_000;

function check(f: Partial<TaskInput>, pointsLocked: boolean, rangeLocked: boolean): TaskErrors {
  const e: TaskErrors = {};
  if (!String(f.name ?? '').trim()) e.name = 'Nhập tên công việc.';
  if (!pointsLocked && !posInt(f.points)) e.points = 'Nhập số nguyên lớn hơn 0.';
  if (!rangeLocked) {
    if (!posInt(f.min)) e.min = 'Nhập số nguyên lớn hơn 0.';
    if (!posInt(f.max)) e.max = 'Nhập số nguyên lớn hơn 0.';
    if (!e.min && !e.max && +f.min! > +f.max!) e.min = 'Điểm tối thiểu không được lớn hơn điểm tối đa.';
  }
  if (f.type !== 'daily' && f.type !== 'weekly') e.type = 'Chọn chu kỳ reset.';
  else if (f.type === 'weekly' && !/^[0-6]$/.test(String(f.weekday ?? ''))) e.weekday = 'Chọn ngày reset trong tuần.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(f.time ?? ''))) e.time = 'Nhập giờ reset hợp lệ.';
  if (!posInt(f.auto)) e.auto = 'Nhập số nguyên lớn hơn 0.';
  else if (!e.type && +f.auto! * (f.unit === 'h' ? 60 : 1) >= cycleMinutes(f.type === 'weekly' ? 0 : null)) {
    e.auto = 'Hạn tự duyệt phải kết thúc trước kỳ reset (dưới ' + (f.type === 'weekly' ? '7 ngày' : '24 giờ') + ').';
  }
  return e;
}
const schedule = (f: Partial<TaskInput>) => ({
  time: String(f.time), weekday: f.type === 'weekly' ? Number(f.weekday) : null,
  wait: Number(f.auto) * (f.unit === 'h' ? 60 : 1),
});

export async function createTask(body: unknown, now: number): Promise<Result<{ id: number }>> {
  const f = (body ?? {}) as Partial<TaskInput>;
  const e = check(f, false, false);
  if (Object.keys(e).length) return fail(400, undefined, e);
  const s = schedule(f);
  const [ins] = await env.DB.batch([
    env.DB.prepare('INSERT INTO tasks (name, min_points, max_points, reset_time, reset_weekday, wait_minutes) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(String(f.name).trim(), +f.min!, +f.max!, s.time, s.weekday, s.wait),
    env.DB.prepare('INSERT INTO task_runs (task_id, points, opened_at, reset_at) VALUES (last_insert_rowid(), ?, ?, ?)')
      .bind(+f.points!, now, nextResetAt(s.time, s.weekday, now)),
  ]);
  return { ok: true, value: { id: Number(ins.meta.last_row_id) } };
}

export async function updateTask(id: number, body: unknown, now: number): Promise<Result> {
  const [t] = await rows('WHERE t.id = ?', id);
  if (!t) return fail(404, 'Không tìm thấy công việc.');
  const f = (body ?? {}) as Partial<TaskInput>;
  const held = t.state === 'IN_PROGRESS' || t.state === 'PENDING';   // BR-02: points locked while being done
  const pointsLocked = held || t.state === 'APPROVED';               // already credited this cycle
  if ((pointsLocked && String(f.points) !== String(t.points)) ||
      (held && (String(f.min) !== String(t.min_points) || String(f.max) !== String(t.max_points)))) {
    return fail(409, 'Không thể sửa điểm khi việc đang được thực hiện hoặc đã hoàn thành trong kỳ này.');
  }
  const e = check(f, pointsLocked, held);
  if (Object.keys(e).length) return fail(400, undefined, e);

  const s = schedule(f);
  const changedSchedule = s.time !== t.reset_time || s.weekday !== t.reset_weekday;
  const stmts = [
    env.DB.prepare('UPDATE tasks SET name = ?, min_points = ?, max_points = ?, reset_time = ?, reset_weekday = ?, wait_minutes = ? WHERE id = ?')
      .bind(String(f.name).trim(), held ? t.min_points : +f.min!, held ? t.max_points : +f.max!, s.time, s.weekday, s.wait, id),
  ];
  if (!pointsLocked && +f.points! !== t.points) {
    stmts.push(env.DB.prepare('UPDATE task_runs SET points = ? WHERE id = ?').bind(+f.points!, t.run_id));
  }
  if (changedSchedule) {
    stmts.push(env.DB.prepare('UPDATE task_runs SET reset_at = ? WHERE id = ?').bind(nextResetAt(s.time, s.weekday, now), t.run_id));
  }
  try {
    await env.DB.batch(stmts);
  } catch (err) {
    // task_unit_fixed: a reward links this task, so daily <-> weekly would mix units (BR-17).
    if (String(err).includes('task in reward')) {
      return fail(400, undefined, { type: 'Việc đã gắn với phần thưởng nên không đổi được giữa hằng ngày và hằng tuần.' });
    }
    // guard_range / guard_run: someone took the task between our read and this write.
    if (/points locked|invalid run update/.test(String(err))) return fail(409, 'Việc vừa có người nhận. Không thể sửa điểm lúc này.');
    throw err;
  }
  return { ok: true, value: undefined };
}

export async function deleteTask(id: number, now: number): Promise<Result> {
  const [t] = await rows('WHERE t.id = ?', id);
  if (!t) return fail(404, 'Không tìm thấy công việc.');
  try {
    // One batch = one transaction: if guard_task_delete refuses the task, its rewards stay too.
    await env.DB.batch([
      env.DB.prepare(`UPDATE rewards SET deleted_at = ? WHERE id IN (SELECT reward_id FROM (${OPEN_REWARDS}) WHERE task_id = ?)`).bind(now, id),
      env.DB.prepare('UPDATE tasks SET deleted_at = ? WHERE id = ?').bind(now, id),
    ]);
  } catch (err) {
    const e = String(err);
    if (e.includes('task held')) return fail(409, 'Việc này đang có người làm hoặc chờ duyệt nên chưa thể xóa.');
    if (e.includes('task exempt')) return fail(409, 'Việc này thuộc phần thưởng đang được thực hiện nên chưa thể xóa.');
    if (e.includes('task deleted')) return fail(404, 'Không tìm thấy công việc.');
    throw err;
  }
  return { ok: true, value: undefined };
}

/* ---------- member: take / cancel ---------- */

export async function take(me: PublicUser, id: number, now: number): Promise<Result<{ name: string }>> {
  const [t] = await rows('WHERE t.id = ?', id);
  if (!t) return fail(404, 'Không tìm thấy công việc.');
  try {
    // BR-01: one_holder_or_winner decides when two members click at the same time.
    // guard_claim re-checks the run is open, the member role and active exemptions (BR-08).
    await env.DB.prepare('INSERT INTO claims (run_id, member_id, task_name, taken_at) VALUES (?, ?, ?, ?)')
      .bind(t.run_id, me.id, t.name, now).run();
  } catch (err) {
    if (String(err).includes('exempt')) return fail(409, 'Bạn đang được miễn việc này nên không thể nhận.');
    if (/UNIQUE|invalid claim/.test(String(err))) return fail(409, 'Việc này đã có người nhận hoặc chưa mở lại.');
    throw err;
  }
  return { ok: true, value: { name: t.name } };
}

export async function cancel(me: PublicUser, id: number, now: number): Promise<Result> {
  const r = await env.DB.prepare(
    `UPDATE claims SET state = 'CANCELLED', resolved_at = ?
     WHERE member_id = ? AND state = 'IN_PROGRESS'
       AND run_id = (SELECT id FROM task_runs WHERE task_id = ? AND closed_at IS NULL)`,
  ).bind(now, me.id, id).run();
  if (!r.meta.changes) return fail(409, 'Bạn không còn giữ việc này.');
  return { ok: true, value: undefined };
}

/* ---------- Done and approval (FR-03, FR-09, BR-03, BR-04) ---------- */

export async function reportDone(me: PublicUser, id: number, now: number): Promise<Result> {
  const [t] = await rows('WHERE t.id = ?', id);
  if (!t || t.state !== 'IN_PROGRESS' || t.member_id !== me.id) {
    return fail(409, 'Việc này đã được báo hoàn thành hoặc không thuộc về bạn.');
  }
  // The state condition makes a second Done (double click, second device) change nothing.
  const r = await env.DB.prepare(
    `UPDATE claims SET state = 'PENDING', done_at = ?, deadline_at = ? WHERE id = ? AND member_id = ? AND state = 'IN_PROGRESS'`,
  ).bind(now, approvalDeadline(now, t.wait_minutes, t.reset_at), t.claim_id, me.id).run();
  if (!r.meta.changes) return fail(409, 'Việc này đã được báo hoàn thành hoặc không thuộc về bạn.');
  return { ok: true, value: undefined };
}

// The single place a claim becomes APPROVED without an Admin. The ledger view credits APPROVED claims,
// and PENDING -> APPROVED can happen only once, so each completion is credited once (BR-04).
export async function autoApproveDue(now: number): Promise<void> {
  await env.DB.prepare(`UPDATE claims SET state = 'APPROVED', resolved_at = deadline_at WHERE state = 'PENDING' AND deadline_at <= ?`)
    .bind(now).run();
}

async function decide(admin: PublicUser, claimId: number, now: number, state: 'APPROVED' | 'DECLINED'): Promise<Result<{ member: string; points: number; name: string }>> {
  await autoApproveDue(now);   // past its deadline, the stored deadline decides, not the click
  // Only a still-PENDING claim before its deadline changes: a second Admin, a double click or Cron change nothing.
  const r = await env.DB.prepare(`UPDATE claims SET state = ?, resolved_at = ?, reviewed_by = ? WHERE id = ? AND state = 'PENDING' AND ? < deadline_at`)
    .bind(state, now, admin.id, claimId, now).run();
  if (!r.meta.changes) return fail(409, 'Công việc này không còn chờ duyệt.');
  const info = await env.DB.prepare(`SELECT u.username AS member, r.points, c.task_name AS name FROM claims c
      JOIN users u ON u.id = c.member_id JOIN task_runs r ON r.id = c.run_id WHERE c.id = ?`).bind(claimId).first<{ member: string; points: number; name: string }>();
  return { ok: true, value: info! };
}
export const approve = (admin: PublicUser, claimId: number, now: number) => decide(admin, claimId, now, 'APPROVED');
export const decline = (admin: PublicUser, claimId: number, now: number) => decide(admin, claimId, now, 'DECLINED');

export async function listPending(): Promise<PendingItem[]> {
  return (await env.DB.prepare(
    `SELECT c.id AS claimId, c.task_name AS name, u.username AS member, r.points, c.done_at AS doneAt, c.deadline_at AS deadline
     FROM claims c JOIN users u ON u.id = c.member_id JOIN task_runs r ON r.id = c.run_id
     WHERE c.state = 'PENDING' ORDER BY c.deadline_at`,
  ).all<PendingItem>()).results;
}

export async function feedback(me: PublicUser): Promise<Feedback[]> {
  return (await env.DB.prepare(
    `SELECT id AS claimId, task_name AS name, resolved_at AS at FROM claims
     WHERE member_id = ? AND state = 'DECLINED' AND dismissed_at IS NULL ORDER BY resolved_at DESC`,
  ).bind(me.id).all<Feedback>()).results;
}

export async function dismissFeedback(me: PublicUser, claimId: number, now: number): Promise<void> {
  await env.DB.prepare(`UPDATE claims SET dismissed_at = ? WHERE id = ? AND member_id = ? AND state = 'DECLINED' AND dismissed_at IS NULL`)
    .bind(now, claimId, me.id).run();
}

export async function listMine(me: PublicUser, now: number): Promise<MineResponse> {
  const cur = await rows('WHERE c.member_id = ?', me.id);
  const finished = (await env.DB.prepare(
    `SELECT c.id AS claimId, c.task_name AS name, c.resolved_at AS at, r.points FROM claims c JOIN task_runs r ON r.id = c.run_id
     WHERE c.member_id = ? AND c.state = 'APPROVED' ORDER BY c.resolved_at DESC`,
  ).bind(me.id).all<MineResponse['finished'][number]>()).results;
  const pending = (await env.DB.prepare(
    `SELECT c.run_id, c.done_at, c.deadline_at FROM claims c WHERE c.member_id = ? AND c.state = 'PENDING'`,
  ).bind(me.id).all<{ run_id: number; done_at: number; deadline_at: number }>()).results;
  return {
    now,
    doing: cur.filter((t) => t.state === 'IN_PROGRESS').map((t) => ({ taskId: t.id, name: t.name, takenAt: t.taken_at! })),
    waiting: cur.filter((t) => t.state === 'PENDING').map((t) => {
      const p = pending.find((x) => x.run_id === t.run_id)!;
      return { taskId: t.id, name: t.name, doneAt: p.done_at, deadline: p.deadline_at };
    }),
    finished,
    feedback: await feedback(me),
  };
}

/* ---------- reset (BR-07) ---------- */

function randomPoints(min: number, max: number): number {
  const span = max - min + 1;
  const limit = Math.floor(0x1_0000_0000 / span) * span;   // rejection sampling keeps it uniform
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return min + (buf[0] % span);
}

export async function resetDue(now: number): Promise<void> {
  for (const t of await rows('WHERE r.reset_at <= ?', now)) {
    const next = nextResetAt(t.reset_time, t.reset_weekday, now);
    try {
      if (skipsReset(t.state)) {
        await env.DB.prepare('UPDATE task_runs SET reset_at = ? WHERE id = ? AND closed_at IS NULL').bind(next, t.run_id).run();
        continue;
      }
      await env.DB.batch([
        env.DB.prepare('UPDATE task_runs SET closed_at = reset_at WHERE id = ? AND closed_at IS NULL').bind(t.run_id),
        env.DB.prepare('INSERT INTO task_runs (task_id, points, opened_at, reset_at) VALUES (?, ?, ?, ?)')
          .bind(t.id, randomPoints(t.min_points, t.max_points), t.reset_at, next),
      ]);
    } catch (err) {
      // Cron and an API request reset the same run: the second batch hits one_current_run / UNIQUE and rolls back.
      if (!/UNIQUE|invalid run update/.test(String(err))) throw err;
    }
  }
}
