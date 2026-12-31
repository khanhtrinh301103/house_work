import { env } from 'cloudflare:workers';
import type { AdminReward, MemberReward, MyRedemption, PublicUser, RewardErrors, RewardInput, RewardsResponse, RewardTaskOption, RewardUnit } from '../../../shared/contracts';
import { exemptionWindow, unitOf } from './exemptions';

type Fail = { ok: false; status: number; msg?: string; errors?: RewardErrors };
type Result<T = undefined> = { ok: true; value: T } | Fail;
const fail = (status: number, msg?: string, errors?: RewardErrors): Fail => ({ ok: false, status, msg, errors });
const posInt = (v: unknown, max: number) => /^\d+$/.test(String(v ?? '').trim()) && +String(v) > 0 && +String(v) <= max;
const UNITS: RewardUnit[] = ['DAY', 'WEEK'];

interface RewardRow { id: number; cost: number; value: number; unit: RewardUnit; tasks: string; member_id: number | null; redeemedBy: string | null; redeemedAt: number | null }
const REWARDS = `
  SELECT w.id, w.cost, w.duration_value AS value, w.duration_unit AS unit,
         (SELECT json_group_array(name) FROM (SELECT t.name FROM reward_tasks rt JOIN tasks t ON t.id = rt.task_id
           WHERE rt.reward_id = w.id ORDER BY t.id)) AS tasks,
         d.member_id, u.username AS redeemedBy, d.redeemed_at AS redeemedAt
  FROM rewards w LEFT JOIN redemptions d ON d.reward_id = w.id LEFT JOIN users u ON u.id = d.member_id
  WHERE w.deleted_at IS NULL
  ORDER BY w.id DESC`;
const rewards = async () => (await env.DB.prepare(REWARDS).all<RewardRow>()).results;
const base = (r: RewardRow) => ({ id: r.id, cost: r.cost, value: r.value, unit: r.unit, tasks: JSON.parse(r.tasks) as string[] });

/* ---------- admin (FR-06, BR-17, BR-18) ---------- */

export async function listForAdmin(): Promise<{ rewards: AdminReward[]; tasks: RewardTaskOption[] }> {
  const tasks = (await env.DB.prepare('SELECT id, name, reset_weekday FROM tasks WHERE deleted_at IS NULL ORDER BY id').all<{ id: number; name: string; reset_weekday: number | null }>()).results;
  return {
    rewards: (await rewards()).map((r) => ({ ...base(r), redeemedBy: r.redeemedBy, redeemedAt: r.redeemedAt })),
    tasks: tasks.map((t) => ({ id: t.id, name: t.name, unit: unitOf(t.reset_weekday) })),
  };
}

export async function createReward(body: unknown, now: number): Promise<Result> {
  const f = (body ?? {}) as Partial<RewardInput>;
  const e: RewardErrors = {};
  if (!posInt(f.cost, 1_000_000)) e.cost = 'Nhập số nguyên lớn hơn 0.';
  if (!posInt(f.value, 1000)) e.value = 'Nhập số nguyên lớn hơn 0.';
  const unit = f.unit as RewardUnit;
  if (!UNITS.includes(unit)) e.unit = 'Chọn đơn vị ngày hoặc tuần.';
  const ids = Array.isArray(f.taskIds) ? f.taskIds.map(Number) : [];
  if (!ids.length) e.tasks = 'Chọn ít nhất một công việc.';
  else if (!ids.every((id) => Number.isInteger(id) && id > 0) || new Set(ids).size !== ids.length) e.tasks = 'Danh sách công việc không hợp lệ.';
  else if (!e.unit) {
    const found = (await env.DB.prepare('SELECT id, reset_weekday FROM tasks WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(ids)).all<{ id: number; reset_weekday: number | null }>()).results;
    if (found.length !== ids.length) e.tasks = 'Có công việc không còn tồn tại. Hãy tải lại.';
    else if (found.some((t) => unitOf(t.reset_weekday) !== unit)) {
      e.tasks = unit === 'DAY' ? 'Thưởng theo ngày chỉ gắn với việc hằng ngày.' : 'Thưởng theo tuần chỉ gắn với việc hằng tuần.';
    }
  }
  if (Object.keys(e).length) return fail(400, undefined, e);

  // One batch = one transaction: the reward and its whole task list, or nothing.
  // reward_tasks is WITHOUT ROWID, so last_insert_rowid() still names the new reward.
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO rewards (cost, duration_value, duration_unit, created_at) VALUES (?, ?, ?, ?)').bind(+f.cost!, +f.value!, unit, now),
      env.DB.prepare('INSERT INTO reward_tasks (reward_id, task_id) SELECT last_insert_rowid(), value FROM json_each(?)').bind(JSON.stringify(ids)),
    ]);
  } catch (err) {
    // A task was deleted or changed its cycle between the check above and this write.
    if (String(err).includes('invalid reward task')) return fail(400, undefined, { tasks: 'Có công việc vừa thay đổi. Hãy tải lại.' });
    throw err;
  }
  return { ok: true, value: undefined };
}

export async function deleteReward(id: number, now: number): Promise<Result> {
  try {
    const r = await env.DB.prepare('UPDATE rewards SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').bind(now, id).run();
    if (!r.meta.changes) return fail(404, 'Không tìm thấy phần thưởng.');
  } catch (err) {
    // keep_reward: a redeemed reward is point history.
    if (String(err).includes('immutable reward')) return fail(409, 'Phần thưởng này đã có người đổi nên không thể xóa.');
    throw err;
  }
  return { ok: true, value: undefined };
}

/* ---------- member (FR-11, BR-06, BR-09, BR-19) ---------- */

interface LinkRow { reward_id: number; task_id: number; name: string; reset_at: number; my_state: string | null; my_end: number | null }
const LINKS = `
  SELECT rt.reward_id, t.id AS task_id, t.name, r.reset_at, c.state AS my_state,
         (SELECT max(x.ends_at) FROM redemption_tasks x JOIN redemptions o ON o.id = x.redemption_id
           WHERE o.member_id = ?1 AND x.task_id = t.id) AS my_end
  FROM reward_tasks rt JOIN tasks t ON t.id = rt.task_id
  JOIN task_runs r ON r.task_id = t.id AND r.closed_at IS NULL
  LEFT JOIN claims c ON c.run_id = r.id AND c.member_id = ?1 AND c.state IN ('IN_PROGRESS','PENDING')
  ORDER BY t.id`;

async function state(me: PublicUser) {
  const [balance, all, links] = await Promise.all([
    env.DB.prepare('SELECT coalesce(sum(delta), 0) AS b FROM point_ledger WHERE member_id = ?').bind(me.id).first<number>('b'),
    rewards(),
    env.DB.prepare(LINKS).bind(me.id).all<LinkRow>().then((r) => r.results),
  ]);
  return { balance: balance ?? 0, all, links };
}

// Order matches what the member must fix first. Triggers re-check all of it on insert.
function blockOf(r: RewardRow, links: LinkRow[], balance: number): string | null {
  const mine = links.filter((l) => l.reward_id === r.id);
  const held = mine.find((l) => l.my_state);
  if (held) return `Việc ${held.name} của bạn ${held.my_state === 'PENDING' ? 'đang chờ duyệt' : 'đang làm'}. Cần hoàn thành trước khi đổi.`;
  const exempt = mine.find((l) => l.my_end !== null && l.my_end > l.reset_at);
  if (exempt) return `Bạn đã có quyền miễn việc ${exempt.name}.`;
  if (balance < r.cost) return `Chưa đủ điểm, còn thiếu ${r.cost - balance} điểm.`;
  return null;
}

export async function listForMember(me: PublicUser, now: number): Promise<RewardsResponse> {
  const { balance, all, links } = await state(me);
  const rewardsList: MemberReward[] = all.filter((r) => r.member_id !== me.id).map((r) => ({
    ...base(r), taken: r.member_id !== null, block: r.member_id !== null ? null : blockOf(r, links, balance),
  }));
  const windows = (await env.DB.prepare(
    `SELECT d.reward_id AS id, t.name, x.starts_at AS startsAt, x.ends_at AS endsAt FROM redemptions d
     JOIN redemption_tasks x ON x.redemption_id = d.id JOIN tasks t ON t.id = x.task_id
     WHERE d.member_id = ? ORDER BY x.starts_at, t.id`,
  ).bind(me.id).all<{ id: number; name: string; startsAt: number; endsAt: number }>()).results;
  const mine: MyRedemption[] = all.filter((r) => r.member_id === me.id).map((r) => ({
    id: r.id, cost: r.cost, value: r.value, unit: r.unit, redeemedAt: r.redeemedAt!,
    tasks: windows.filter((w) => w.id === r.id).map(({ name, startsAt, endsAt }) => ({ name, startsAt, endsAt })),
  }));
  return { now, balance, rewards: rewardsList, mine };
}

async function alreadyApplied(me: PublicUser, rewardId: number, requestId: string): Promise<Result | null> {
  const prev = await env.DB.prepare('SELECT reward_id, member_id FROM redemptions WHERE request_id = ?')
    .bind(requestId).first<{ reward_id: number; member_id: number }>();
  if (!prev) return null;
  if (prev.reward_id === rewardId && prev.member_id === me.id) return { ok: true, value: undefined };
  return fail(409, 'Yêu cầu này đã được dùng cho một lần đổi khác.');
}

export async function redeem(me: PublicUser, rewardId: number, body: unknown, now: number): Promise<Result> {
  const requestId = String((body as { requestId?: unknown } | null)?.requestId ?? '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(requestId)) return fail(400, 'Yêu cầu không hợp lệ. Hãy thử lại.');
  // Resent request (double click, retry after a lost response): applied once, never twice.
  const resent = await alreadyApplied(me, rewardId, requestId);
  if (resent) return resent;

  const { balance, all, links } = await state(me);
  const r = all.find((x) => x.id === rewardId);
  if (!r) return fail(404, 'Không tìm thấy phần thưởng.');
  if (r.member_id !== null) return fail(409, 'Đã có người đổi phần thưởng này.');
  const block = blockOf(r, links, balance);
  if (block) return fail(409, block);

  // BR-19: every linked task gets its own window from its own next reset (current run reset_at).
  const windows = links.filter((l) => l.reward_id === r.id).map((l) => {
    const w = exemptionWindow(l.reset_at, r.value, r.unit);
    return { t: l.task_id, s: w.startsAt, e: w.endsAt };
  });
  try {
    // One batch = one transaction: one price deduction and every exemption row, or nothing (BR-06).
    await env.DB.batch([
      env.DB.prepare('INSERT INTO redemptions (request_id, reward_id, member_id, cost, duration_value, duration_unit, redeemed_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(requestId, r.id, me.id, r.cost, r.value, r.unit, now),
      env.DB.prepare(`INSERT INTO redemption_tasks (redemption_id, task_id, starts_at, ends_at)
        SELECT (SELECT id FROM redemptions WHERE request_id = ?), json_extract(value, '$.t'), json_extract(value, '$.s'), json_extract(value, '$.e')
        FROM json_each(?)`).bind(requestId, JSON.stringify(windows)),
    ]);
  } catch (err) {
    const again = await alreadyApplied(me, rewardId, requestId);
    if (again) return again;
    // KT-01: UNIQUE(reward_id) lets only one of two simultaneous redemptions in; triggers catch stale reads.
    if (/UNIQUE|reward unavailable|insufficient points|invalid exemption/.test(String(err))) return fail(409, 'Phần thưởng này không còn đổi được.');
    throw err;
  }
  return { ok: true, value: undefined };
}
