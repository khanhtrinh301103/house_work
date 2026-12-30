/* UNRESOLVED RULES (Scope & Requirements v1.4, section 3.4).
   Temporary decisions, NOT approved requirements. Change only this file when the project owner decides. */

// A1. A task still In Progress or Pending at its reset keeps its holder and locked points and skips that reset.
export const skipsReset = (state: string | null) => state === 'IN_PROGRESS' || state === 'PENDING';

// A2. Done reported close to the reset: the wait is cut so auto-approval lands before the reset
// (Architecture v0.2 proposal, chosen by the user on 31/12/2026). BR-03 and the D1 trigger require deadline < reset.
export const approvalDeadline = (doneAt: number, waitMinutes: number, resetAt: number) =>
  Math.min(doneAt + waitMinutes * 60, resetAt - 1);
