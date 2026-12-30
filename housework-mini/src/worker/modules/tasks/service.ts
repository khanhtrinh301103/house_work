import { env } from 'cloudflare:workers';
import type { AdminTask, MemberTask, PublicUser, TaskErrors, TaskInput, TaskStatus } from '../../../shared/contracts';
import { cycleMinutes, nextResetAt } from '../../time';

type Fail = { ok: false; status: number; msg?: string; errors?: TaskErrors };
type Result<T = undefined> = { ok: true; value: T } | Fail;
const fail = (status: number, msg?: string, errors?: TaskErrors): Fail => ({ ok: false, status, msg, errors });

/* ---------- reading ---------- */

interface Row {
  id: number; name: string; min_points: number; max_points: number; reset_time: string; reset_weekday: number | null;
  wait_minutes: number; run_id: number; points: number; reset_at: number;
  claim_id: number | null; state: string | null; member_id: number | null; holder: string | null; taken_at: number | null;
}
// Current run of every task + its active claim (at most one, by index one_holder_or_winner).
const CURRENT = `
  SELECT t.id, t.name, t.min_points, t.max_points, t.reset_time, t.reset_weekday, t.wait_minutes,
         r.id AS run_id, r.points, r.reset_at,
         c.id AS claim_id, c.state, c.member_id, u.username AS holder, c.taken_at
  FROM tasks t
  JOIN task_runs r ON r.task_id = t.id AND r.closed_at IS NULL
  LEFT JOIN claims c ON c.run_id = r.id AND c.state IN ('IN_PROGRESS','PENDING','APPROVED')
  LEFT JOIN users u ON u.id = c.member_id`;

const STATUS: Record<string, TaskStatus> = { IN_PROGRESS: 'in_progress', PENDING: 'pending', APPROVED: 'completed' };
const statusOf = (r: Row): TaskStatus => (r.state ? STATUS[r.state] : 'available');

async function rows(where = '', ...bind: unknown[]): Promise<Row[]> {
  return (await env.DB.prepare(`${CURRENT} ${where} ORDER BY t.id`).bind(...bind).all<Row>()).results;
}

export async function listForAdmin(): Promise<AdminTask[]> {
  return (await rows()).map((r) => ({
    id: r.id, name: r.name, points: r.points, min: r.min_points, max: r.max_points,
    resetTime: r.reset_time, resetWeekday: r.reset_weekday, waitMinutes: r.wait_minutes,
    status: statusOf(r), holder: r.holder, nextReset: r.reset_at,
  }));
}

export async function listForMember(me: PublicUser): Promise<MemberTask[]> {
  // Built field by field: points, min_points and max_points must never reach a Member (BR-02).
  return (await rows()).map((r) => ({
    id: r.id, name: r.name, status: statusOf(r), holder: r.holder,
    mine: r.member_id === me.id, takenAt: r.member_id === me.id ? r.taken_at : null, nextReset: r.reset_at,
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
    // guard_range / guard_run: someone took the task between our read and this write.
    if (/points locked|invalid run update/.test(String(err))) return fail(409, 'Việc vừa có người nhận. Không thể sửa điểm lúc này.');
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

/* ---------- reset (BR-07) ---------- */

// UNRESOLVED RULE A1 (Scope 3.4), temporary prototype assumption, not an approved requirement:
// a task still In Progress or Pending at reset keeps its holder and locked points and skips this reset.
const skipsReset = (state: string | null) => state === 'IN_PROGRESS' || state === 'PENDING';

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
