import { resetDue } from '../modules/tasks/service';

// Cron entry, once a minute. Uses the same service functions as the API (Architecture v0.2 §4).
// Auto-approval and exemption start/expiry join here in later tasks; auto-approval must run before resets.
export async function processDue(now: number): Promise<void> {
  await resetDue(now);
}
