// Schedules are wall-clock times in Asia/Ho_Chi_Minh (UTC+7, no DST); stored instants are Unix seconds UTC.
const VN = 7 * 3600;
const DAY = 86400;

export const nowSec = () => Math.floor(Date.now() / 1000);

// Daily (weekday null) or weekly (0 = Sunday .. 6 = Saturday) cycle length in minutes.
export const cycleMinutes = (weekday: number | null) => (weekday === null ? 1440 : 10080);

// First reset strictly after `after`. A late cron still lands on the fixed clock time.
export function nextResetAt(resetTime: string, weekday: number | null, after: number): number {
  const [h, m] = resetTime.split(':').map(Number);
  const local = after + VN;
  let c = Math.floor(local / DAY) * DAY + h * 3600 + m * 60;
  if (weekday !== null) c += ((weekday - new Date(local * 1000).getUTCDay() + 7) % 7) * DAY;
  if (c <= local) c += (weekday === null ? 1 : 7) * DAY;
  return c - VN;
}
