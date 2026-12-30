import { autoApproveDue, resetDue } from '../modules/tasks/service';

// Cron entry, once a minute. Same service functions as the API (Architecture v0.2 §4).
// Order matters: deadlines are always before the reset, so auto-approvals run first.
// Exemption start/expiry joins here with the rewards task.
export async function processDue(now: number): Promise<void> {
  await autoApproveDue(now);
  await resetDue(now);
}
