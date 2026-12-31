// Types shared by the Worker API and the web app. Only public fields live here.
export type Role = 'USER' | 'ADMIN';

export interface PublicUser {
  id: number;
  username: string;
  role: Role;
}

export type FieldErrors = Partial<Record<'username' | 'password' | 'confirm', string>>;

export interface ApiError {
  msg?: string;
  errors?: Record<string, string>;   // field name -> Vietnamese message
}

export interface RegisterBody {
  username: string;
  password: string;
  confirm: string;
}

export interface LoginBody {
  username: string;
  password: string;
}

export type TaskStatus = 'available' | 'in_progress' | 'pending' | 'completed';

// Admin sees the point configuration.
export interface AdminTask {
  id: number;
  name: string;
  points: number;
  min: number;
  max: number;
  resetTime: string;              // 'HH:MM', Vietnam time
  resetWeekday: number | null;    // null = daily, 0 = Sunday
  waitMinutes: number;
  status: TaskStatus;
  holder: string | null;
  nextReset: number;              // Unix seconds
  openRewards: number;            // unredeemed rewards that are deleted together with this task
}

// BR-02: a Member never receives points, ranges or future points. Do not add point fields here.
export interface MemberTask {
  id: number;
  name: string;
  status: TaskStatus;
  holder: string | null;
  mine: boolean;
  takenAt: number | null;         // only for the member's own claim
  nextReset: number;              // shown on completed tasks ("mở lại sau kỳ reset lúc ...")
  exempt: { from: number; to: number } | null;   // the member's own exemption active now (BR-08)
}

export interface TaskInput {
  name: string;
  points: string;
  min: string;
  max: string;
  type: 'daily' | 'weekly';
  weekday: string;
  time: string;
  auto: string;
  unit: 'h' | 'm';
}

export type TaskErrors = Partial<Record<keyof TaskInput, string>>;

// Admin "Chờ duyệt" list (Admin may see points).
export interface PendingItem {
  claimId: number;
  name: string;
  member: string;
  points: number;
  doneAt: number;
  deadline: number;
}

// Declined claim the member has not dismissed yet (screen 26).
export interface Feedback {
  claimId: number;
  name: string;
  at: number;
}

// Quỹ điểm: the caller's own balance and ledger only (FR-10).
export type LedgerKind = 'EARN' | 'OUT' | 'IN' | 'REDEEM';
export interface PointsResponse {
  balance: number;
  history: { kind: LedgerKind; title: string; delta: number; at: number }[];
}

// Admin Thành viên (FR-04, FR-05).
export interface MemberSummary { id: number; username: string; balance: number; done: number }
export interface CompletedRow { claimId: number; name: string; at: number; points: number }
export interface TransferInput { from: string; to: string; amount: string; requestId: string }
export type TransferErrors = Partial<Record<'from' | 'to' | 'amount', string>>;

// Phần thưởng (FR-06, FR-11). DAY rewards link daily tasks only, WEEK rewards weekly tasks only (BR-17).
export type RewardUnit = 'DAY' | 'WEEK';
export interface RewardInput { cost: string; value: string; unit: RewardUnit | ''; taskIds: number[] }
export type RewardErrors = Partial<Record<'cost' | 'value' | 'unit' | 'tasks', string>>;
export interface RewardTaskOption { id: number; name: string; unit: RewardUnit }
export interface AdminReward {
  id: number; cost: number; value: number; unit: RewardUnit; tasks: string[];
  redeemedBy: string | null; redeemedAt: number | null;
}
export interface MemberReward {
  id: number; cost: number; value: number; unit: RewardUnit; tasks: string[];
  taken: boolean;          // someone already redeemed it (BR-09)
  block: string | null;    // why the caller cannot redeem it now
}
export interface MyRedemption {
  id: number; cost: number; value: number; unit: RewardUnit; redeemedAt: number;
  tasks: { name: string; startsAt: number; endsAt: number }[];
}
export interface RewardsResponse { now: number; balance: number; rewards: MemberReward[]; mine: MyRedemption[] }

// "Việc của tôi". Points appear only on the member's own approved completions (FR-10).
export interface MineResponse {
  now: number;
  doing: { taskId: number; name: string; takenAt: number }[];
  waiting: { taskId: number; name: string; doneAt: number; deadline: number }[];
  finished: { claimId: number; name: string; at: number; points: number }[];
  feedback: Feedback[];
}

/* ---------- overview and work history (FR-04) ---------- */

export type HistoryFilter = 'all' | 'done' | 'undone';
export interface HistoryRow {
  runId: number; name: string; done: boolean;
  member: string | null; points: number | null;   // null when nobody completed the cycle
  at: number;                                     // completed, reset or deleted at
  deleted: boolean;                               // the task no longer exists in the task list
}
export interface HistoryResponse { rows: HistoryRow[]; more: boolean }
export interface OverviewResponse { now: number; tasks: AdminTask[]; members: MemberSummary[]; recent: HistoryRow[] }
