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

// "Việc của tôi". Points appear only on the member's own approved completions (FR-10).
export interface MineResponse {
  now: number;
  doing: { taskId: number; name: string; takenAt: number }[];
  waiting: { taskId: number; name: string; doneAt: number; deadline: number }[];
  finished: { claimId: number; name: string; at: number; points: number }[];
  feedback: Feedback[];
}
