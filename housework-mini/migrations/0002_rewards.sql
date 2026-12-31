-- Housework Mini | v1.6 rewards: one reward exempts one or more tasks of the same cycle unit (FR-06, BR-17..20).
-- The v0.2 rewards/redemptions tables were never written by the app (no API existed);
-- both were verified empty on local and remote D1 before this migration, so no data is carried over.

DROP TRIGGER guard_claim;
DROP VIEW point_ledger;
DROP TABLE redemptions;   -- also drops guard_redeem, guard_activate, no_redeem_delete and its indexes
DROP TABLE rewards;       -- also drops reward_task_fixed and rewards_task

CREATE TABLE rewards (
 id INTEGER PRIMARY KEY,
 cost INTEGER NOT NULL CHECK(cost>0),
 duration_value INTEGER NOT NULL CHECK(duration_value>0),
 -- DAY = 24 h, only for daily tasks. WEEK = 7 days, only for weekly tasks. Never converted (BR-17).
 duration_unit TEXT NOT NULL CHECK(duration_unit IN ('DAY','WEEK')),
 created_at INTEGER NOT NULL
) STRICT;

-- BR-18: each task once per reward.
CREATE TABLE reward_tasks (
 reward_id INTEGER NOT NULL REFERENCES rewards(id),
 task_id INTEGER NOT NULL REFERENCES tasks(id),
 PRIMARY KEY(reward_id,task_id)
) STRICT, WITHOUT ROWID;

-- BR-09 / KT-01: UNIQUE(reward_id) = one redemption per reward, forever, for the whole family.
-- UNIQUE(request_id) = a resent request is applied once. Price and duration are snapshots.
CREATE TABLE redemptions (
 id INTEGER PRIMARY KEY,
 request_id TEXT NOT NULL UNIQUE,
 reward_id INTEGER NOT NULL UNIQUE REFERENCES rewards(id),
 member_id INTEGER NOT NULL REFERENCES users(id),
 cost INTEGER NOT NULL CHECK(cost>0),
 duration_value INTEGER NOT NULL CHECK(duration_value>0),
 duration_unit TEXT NOT NULL CHECK(duration_unit IN ('DAY','WEEK')),
 redeemed_at INTEGER NOT NULL
) STRICT;

-- BR-06 / BR-19: each task is exempt from its own next reset for the full duration.
CREATE TABLE redemption_tasks (
 redemption_id INTEGER NOT NULL REFERENCES redemptions(id),
 task_id INTEGER NOT NULL REFERENCES tasks(id),
 starts_at INTEGER NOT NULL,
 ends_at INTEGER NOT NULL CHECK(ends_at>starts_at),
 PRIMARY KEY(redemption_id,task_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX exemptions ON redemption_tasks(task_id,ends_at);

-- Same definition as v0.2: one REDEEM entry per redemption, never per task.
CREATE VIEW point_ledger(member_id,kind,source_id,delta,event_at) AS
 SELECT c.member_id,'EARN',c.id,r.points,c.resolved_at
 FROM claims c JOIN task_runs r ON r.id=c.run_id WHERE c.state='APPROVED'
 UNION ALL SELECT from_id,'OUT',id,-amount,created_at FROM point_transfers
 UNION ALL SELECT to_id,'IN',id,amount,created_at FROM point_transfers
 UNION ALL SELECT member_id,'REDEEM',id,-cost,redeemed_at FROM redemptions;

-- BR-08: an exempt member cannot take that task inside [starts_at, ends_at).
CREATE TRIGGER guard_claim BEFORE INSERT ON claims BEGIN
 SELECT RAISE(ABORT,'invalid claim') WHERE NEW.state<>'IN_PROGRESS' OR NOT EXISTS (
   SELECT 1 FROM task_runs r JOIN tasks t ON t.id=r.task_id
   JOIN users u ON u.id=NEW.member_id AND u.role='USER'
   WHERE r.id=NEW.run_id AND r.closed_at IS NULL AND NEW.taken_at>=r.opened_at
   AND NEW.taken_at<r.reset_at AND t.name=NEW.task_name);
 SELECT RAISE(ABORT,'exempt') WHERE EXISTS (
   SELECT 1 FROM task_runs r JOIN redemption_tasks x ON x.task_id=r.task_id
   JOIN redemptions d ON d.id=x.redemption_id
   WHERE r.id=NEW.run_id AND d.member_id=NEW.member_id
   AND x.starts_at<=NEW.taken_at AND NEW.taken_at<x.ends_at);
END;

-- BR-17: unit must match the task cycle; a redeemed reward's list is closed.
CREATE TRIGGER guard_reward_task BEFORE INSERT ON reward_tasks BEGIN
 SELECT RAISE(ABORT,'invalid reward task') WHERE NOT EXISTS (
   SELECT 1 FROM rewards w JOIN tasks t ON t.id=NEW.task_id
   WHERE w.id=NEW.reward_id
   AND (w.duration_unit='DAY')=(t.reset_weekday IS NULL)
   AND NOT EXISTS (SELECT 1 FROM redemptions WHERE reward_id=w.id));
END;

-- FR-11: a USER with enough points, not holding any linked task, pays the reward's own price.
CREATE TRIGGER guard_redeem BEFORE INSERT ON redemptions BEGIN
 SELECT RAISE(ABORT,'reward unavailable') WHERE NOT EXISTS (
   SELECT 1 FROM rewards w JOIN users u ON u.id=NEW.member_id AND u.role='USER'
   WHERE w.id=NEW.reward_id AND w.cost=NEW.cost AND w.duration_value=NEW.duration_value
   AND w.duration_unit=NEW.duration_unit AND NEW.redeemed_at>=w.created_at
   AND EXISTS (SELECT 1 FROM reward_tasks WHERE reward_id=w.id)
   AND NOT EXISTS (SELECT 1 FROM reward_tasks rt JOIN task_runs r ON r.task_id=rt.task_id AND r.closed_at IS NULL
     JOIN claims c ON c.run_id=r.id AND c.member_id=NEW.member_id AND c.state IN ('IN_PROGRESS','PENDING')
     WHERE rt.reward_id=w.id));
 SELECT RAISE(ABORT,'insufficient points') WHERE NEW.cost>
  (SELECT coalesce(sum(delta),0) FROM point_ledger WHERE member_id=NEW.member_id);
END;

-- BR-19: starts at the task's next reset (current run reset_at), lasts exactly the redeemed duration,
-- and never overlaps another exemption of the same member for the same task.
CREATE TRIGGER guard_exempt BEFORE INSERT ON redemption_tasks BEGIN
 SELECT RAISE(ABORT,'invalid exemption') WHERE NOT EXISTS (
   SELECT 1 FROM redemptions d JOIN reward_tasks rt ON rt.reward_id=d.reward_id AND rt.task_id=NEW.task_id
   JOIN task_runs r ON r.task_id=NEW.task_id AND r.closed_at IS NULL
   WHERE d.id=NEW.redemption_id AND NEW.starts_at=r.reset_at AND NEW.starts_at>=d.redeemed_at
   AND NEW.ends_at-NEW.starts_at=d.duration_value*CASE d.duration_unit WHEN 'WEEK' THEN 604800 ELSE 86400 END)
  OR EXISTS (
   SELECT 1 FROM redemptions d JOIN redemptions o ON o.member_id=d.member_id
   JOIN redemption_tasks x ON x.redemption_id=o.id AND x.task_id=NEW.task_id
   WHERE d.id=NEW.redemption_id AND o.id<>d.id AND x.starts_at<NEW.ends_at AND NEW.starts_at<x.ends_at);
END;

-- A linked task keeps its cycle unit, otherwise the reward would mix daily and weekly (BR-17).
CREATE TRIGGER task_unit_fixed BEFORE UPDATE OF reset_weekday ON tasks
 WHEN (OLD.reset_weekday IS NULL)<>(NEW.reset_weekday IS NULL)
 AND EXISTS (SELECT 1 FROM reward_tasks WHERE task_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'task in reward'); END;

-- History is immutable; v1.6 has no reward editing.
CREATE TRIGGER keep_reward BEFORE UPDATE ON rewards BEGIN SELECT RAISE(ABORT,'immutable reward'); END;
CREATE TRIGGER no_reward_delete BEFORE DELETE ON rewards BEGIN SELECT RAISE(ABORT,'immutable reward'); END;
CREATE TRIGGER keep_reward_task BEFORE UPDATE ON reward_tasks BEGIN SELECT RAISE(ABORT,'immutable reward'); END;
CREATE TRIGGER no_reward_task_delete BEFORE DELETE ON reward_tasks BEGIN SELECT RAISE(ABORT,'immutable reward'); END;
CREATE TRIGGER keep_redemption BEFORE UPDATE ON redemptions BEGIN SELECT RAISE(ABORT,'immutable redemption'); END;
CREATE TRIGGER no_redeem_delete BEFORE DELETE ON redemptions BEGIN SELECT RAISE(ABORT,'immutable redemption'); END;
CREATE TRIGGER keep_exemption BEFORE UPDATE ON redemption_tasks BEGIN SELECT RAISE(ABORT,'immutable redemption'); END;
CREATE TRIGGER no_exemption_delete BEFORE DELETE ON redemption_tasks BEGIN SELECT RAISE(ABORT,'immutable redemption'); END;
