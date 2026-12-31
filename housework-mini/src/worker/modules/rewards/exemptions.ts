import type { RewardUnit } from '../../../shared/contracts';

// BR-19: one day = 24 h, one week = 7 days. Must match guard_exempt in migrations/0002_rewards.sql.
export const UNIT_SECONDS: Record<RewardUnit, number> = { DAY: 86_400, WEEK: 604_800 };

// BR-17: a daily task (reset_weekday NULL) takes DAY rewards, a weekly task WEEK rewards.
export const unitOf = (weekday: number | null): RewardUnit => (weekday === null ? 'DAY' : 'WEEK');

// Each task starts at its own next reset and stays exempt for the full redeemed duration.
export function exemptionWindow(resetAt: number, value: number, unit: RewardUnit): { startsAt: number; endsAt: number } {
  return { startsAt: resetAt, endsAt: resetAt + value * UNIT_SECONDS[unit] };
}
