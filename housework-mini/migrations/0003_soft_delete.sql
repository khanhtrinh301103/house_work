-- Housework Mini | Admin deletes tasks and unredeemed rewards.
-- Soft delete: claims, runs and redemptions point at these rows and feed point_ledger, so rows must stay.
-- It also keeps ids from being reused, so a stale screen can never redeem a different reward.
ALTER TABLE tasks ADD COLUMN deleted_at INTEGER;
ALTER TABLE rewards ADD COLUMN deleted_at INTEGER;

-- A task is deletable when nobody holds it, no exemption on it is active or waiting to start,
-- and no unredeemed reward still offers it (the app deletes those rewards first, in the same batch).
CREATE TRIGGER guard_task_delete BEFORE UPDATE OF deleted_at ON tasks BEGIN
 SELECT RAISE(ABORT,'task deleted') WHERE OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL;
 SELECT RAISE(ABORT,'task held') WHERE EXISTS (
   SELECT 1 FROM task_runs r JOIN claims c ON c.run_id=r.id
   WHERE r.task_id=OLD.id AND r.closed_at IS NULL AND c.state IN ('IN_PROGRESS','PENDING'));
 SELECT RAISE(ABORT,'task exempt') WHERE EXISTS (
   SELECT 1 FROM redemption_tasks WHERE task_id=OLD.id AND ends_at>NEW.deleted_at);
 SELECT RAISE(ABORT,'task has open reward') WHERE EXISTS (
   SELECT 1 FROM reward_tasks rt JOIN rewards w ON w.id=rt.reward_id AND w.deleted_at IS NULL
   WHERE rt.task_id=OLD.id AND NOT EXISTS (SELECT 1 FROM redemptions WHERE reward_id=w.id));
END;

-- Rewards stay immutable, except for being deleted once while nobody has redeemed them.
DROP TRIGGER keep_reward;
CREATE TRIGGER keep_reward BEFORE UPDATE ON rewards
 WHEN OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL OR NEW.id<>OLD.id OR NEW.cost<>OLD.cost
 OR NEW.duration_value<>OLD.duration_value OR NEW.duration_unit<>OLD.duration_unit OR NEW.created_at<>OLD.created_at
 OR EXISTS (SELECT 1 FROM redemptions WHERE reward_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'immutable reward'); END;

-- Requests that read the row just before it was deleted.
CREATE TRIGGER no_deleted_claim BEFORE INSERT ON claims
 WHEN EXISTS (SELECT 1 FROM task_runs r JOIN tasks t ON t.id=r.task_id WHERE r.id=NEW.run_id AND t.deleted_at IS NOT NULL)
 BEGIN SELECT RAISE(ABORT,'invalid claim'); END;
CREATE TRIGGER no_deleted_link BEFORE INSERT ON reward_tasks
 WHEN EXISTS (SELECT 1 FROM tasks WHERE id=NEW.task_id AND deleted_at IS NOT NULL)
 OR EXISTS (SELECT 1 FROM rewards WHERE id=NEW.reward_id AND deleted_at IS NOT NULL)
 BEGIN SELECT RAISE(ABORT,'invalid reward task'); END;
CREATE TRIGGER no_deleted_redeem BEFORE INSERT ON redemptions
 WHEN EXISTS (SELECT 1 FROM rewards WHERE id=NEW.reward_id AND deleted_at IS NOT NULL)
 BEGIN SELECT RAISE(ABORT,'reward unavailable'); END;
