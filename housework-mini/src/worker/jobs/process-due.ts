// Cron entry: will run due auto-approvals, then resets, then exemption start/expiry,
// in time order, via the same service functions the API uses (Architecture v0.2 §4).
// ponytail: no-op until modules/tasks and modules/rewards exist.
export async function processDue(_now: number): Promise<void> {}
