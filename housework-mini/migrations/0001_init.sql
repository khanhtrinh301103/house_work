-- Housework Mini | D1 / SQLite | v0.2 | DDL cho cơ sở dữ liệu trống
-- Mốc *_at là Unix giây UTC. Worker tính lịch theo Asia/Ho_Chi_Minh.
-- D1 bật foreign keys mặc định. Khi thử SQLite cục bộ, bật PRAGMA foreign_keys=ON.
-- Worker kiểm tra phiên, quyền, danh tính, xử lý mốc đã đến hạn trước thao tác.
-- Chỉ trả danh sách trường cho phép theo vai trò. Không trả điểm ẩn cho Member.
CREATE TABLE users (
 id INTEGER PRIMARY KEY,
 username TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(username))>0),
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'USER' CHECK(role IN ('USER','ADMIN'))
) STRICT;

CREATE TABLE sessions (
 token_hash TEXT PRIMARY KEY,
 user_id INTEGER NOT NULL REFERENCES users(id),
 expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE tasks (
 id INTEGER PRIMARY KEY,
 name TEXT NOT NULL CHECK(length(trim(name))>0),
 min_points INTEGER NOT NULL CHECK(min_points>0),
 max_points INTEGER NOT NULL CHECK(max_points>=min_points),
 -- Giờ trên đồng hồ Việt Nam (Asia/Ho_Chi_Minh), HH:MM từ 00:00 đến 23:59.
 -- Ví dụ '05:00' và reset_weekday NULL = 05:00 sáng hằng ngày, kể cả khi tạo lúc 20:00.
 reset_time TEXT NOT NULL CHECK (
   length(CAST(reset_time AS BLOB)) = 5
   AND reset_time GLOB '[0-2][0-9]:[0-5][0-9]'
   AND substr(reset_time,1,2) <= '23'
 ),
 -- NULL = hằng ngày. 0 = Chủ nhật, 1 = Thứ hai, ... 6 = Thứ bảy.
 reset_weekday INTEGER CHECK(reset_weekday BETWEEN 0 AND 6),
 -- Thời lượng chờ tự duyệt tính bằng phút kể từ khi báo Done.
 wait_minutes INTEGER NOT NULL CHECK(wait_minutes>0 AND
   wait_minutes < CASE WHEN reset_weekday IS NULL THEN 1440 ELSE 10080 END)
) STRICT;

CREATE TABLE task_runs (
 id INTEGER PRIMARY KEY,
 task_id INTEGER NOT NULL REFERENCES tasks(id),
 points INTEGER NOT NULL CHECK(points>0),
 opened_at INTEGER NOT NULL,
 -- Worker xác định ngày và giờ reset theo lịch địa phương rồi đổi thành Unix giây UTC.
 -- Nếu Cron chạy trễ, lần tiếp theo vẫn theo giờ cố định trong tasks.reset_time.
 reset_at INTEGER NOT NULL CHECK(reset_at>opened_at),
 closed_at INTEGER CHECK(closed_at IS NULL OR closed_at=reset_at),
 UNIQUE(task_id,opened_at)
) STRICT;
-- Lượt đã duyệt vẫn là lượt hiện hành đến khi reset.
CREATE UNIQUE INDEX one_current_run ON task_runs(task_id) WHERE closed_at IS NULL;
CREATE INDEX runs_due ON task_runs(reset_at) WHERE closed_at IS NULL;

CREATE TABLE claims (
 id INTEGER PRIMARY KEY,
 run_id INTEGER NOT NULL REFERENCES task_runs(id),
 member_id INTEGER NOT NULL REFERENCES users(id),
 task_name TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'IN_PROGRESS'
   CHECK(state IN ('IN_PROGRESS','PENDING','CANCELLED','DECLINED','APPROVED')),
 taken_at INTEGER NOT NULL,
 done_at INTEGER,
 -- Hạn tự duyệt cụ thể của lần báo Done. Đồng hồ đếm ngược lấy deadline_at trừ giờ hiện tại.
 deadline_at INTEGER,
 resolved_at INTEGER,
 reviewed_by INTEGER REFERENCES users(id),
 dismissed_at INTEGER,
 CHECK((state IN ('IN_PROGRESS','CANCELLED') AND done_at IS NULL AND deadline_at IS NULL)
   OR (state IN ('PENDING','DECLINED','APPROVED') AND done_at IS NOT NULL
       AND deadline_at IS NOT NULL AND done_at>=taken_at AND deadline_at>=done_at)),
 CHECK((state IN ('IN_PROGRESS','PENDING') AND resolved_at IS NULL) OR
       (state IN ('CANCELLED','DECLINED','APPROVED') AND resolved_at IS NOT NULL
        AND resolved_at>=coalesce(done_at,taken_at))),
 CHECK((state='DECLINED' AND reviewed_by IS NOT NULL) OR state='APPROVED'
       OR (state IN ('IN_PROGRESS','PENDING','CANCELLED') AND reviewed_by IS NULL)),
 CHECK(dismissed_at IS NULL OR (state='DECLINED' AND dismissed_at>=resolved_at)),
 CHECK(state NOT IN ('APPROVED','DECLINED') OR
       (reviewed_by IS NOT NULL AND resolved_at<deadline_at) OR
       (state='APPROVED' AND reviewed_by IS NULL AND resolved_at=deadline_at))
) STRICT;
-- Hủy nhận và từ chối vẫn được lưu trong lịch sử.
CREATE UNIQUE INDEX one_holder_or_winner ON claims(run_id)
 WHERE state IN ('IN_PROGRESS','PENDING','APPROVED');
CREATE INDEX claims_due ON claims(deadline_at) WHERE state='PENDING';
CREATE INDEX member_history ON claims(member_id,resolved_at);

CREATE TABLE rewards (
 id INTEGER PRIMARY KEY,
 task_id INTEGER NOT NULL REFERENCES tasks(id),
 cost INTEGER NOT NULL CHECK(cost>0),
 days INTEGER NOT NULL CHECK(days>0)
) STRICT;
CREATE INDEX rewards_task ON rewards(task_id);

CREATE TABLE redemptions (
 id INTEGER PRIMARY KEY,
 request_id TEXT NOT NULL UNIQUE,
 reward_id INTEGER NOT NULL REFERENCES rewards(id),
 member_id INTEGER NOT NULL REFERENCES users(id),
 cost INTEGER NOT NULL CHECK(cost>0),
 days INTEGER NOT NULL CHECK(days>0),
 redeemed_at INTEGER NOT NULL,
 starts_at INTEGER,
 ends_at INTEGER,
 CHECK((starts_at IS NULL AND ends_at IS NULL) OR
   (starts_at IS NOT NULL AND ends_at IS NOT NULL AND starts_at>=redeemed_at
   AND ends_at>starts_at))
) STRICT;
CREATE INDEX exemptions ON redemptions(member_id,reward_id,ends_at);
CREATE INDEX waiting_rewards ON redemptions(reward_id) WHERE starts_at IS NULL;

CREATE TABLE point_transfers (
 id INTEGER PRIMARY KEY,
 request_id TEXT NOT NULL UNIQUE,
 from_id INTEGER NOT NULL REFERENCES users(id),
 to_id INTEGER NOT NULL REFERENCES users(id),
 admin_id INTEGER NOT NULL REFERENCES users(id),
 amount INTEGER NOT NULL CHECK(amount>0),
 created_at INTEGER NOT NULL,
 CHECK(from_id<>to_id)
) STRICT;
CREATE INDEX outgoing ON point_transfers(from_id);
CREATE INDEX incoming ON point_transfers(to_id);

-- Mỗi bút toán có khóa (kind, source_id).
CREATE VIEW point_ledger(member_id,kind,source_id,delta,event_at) AS
 SELECT c.member_id,'EARN',c.id,r.points,c.resolved_at
 FROM claims c JOIN task_runs r ON r.id=c.run_id WHERE c.state='APPROVED'
 UNION ALL SELECT from_id,'OUT',id,-amount,created_at FROM point_transfers
 UNION ALL SELECT to_id,'IN',id,amount,created_at FROM point_transfers
 UNION ALL SELECT member_id,'REDEEM',id,-cost,redeemed_at FROM redemptions;
-- Số dư: SELECT coalesce(sum(delta),0) FROM point_ledger WHERE member_id=?;

-- Các lệnh cập nhật trạng thái phải kèm mã lần nhận và trạng thái cũ.
CREATE TRIGGER guard_claim BEFORE INSERT ON claims BEGIN
 SELECT RAISE(ABORT,'invalid claim') WHERE NEW.state<>'IN_PROGRESS' OR NOT EXISTS (
   SELECT 1 FROM task_runs r JOIN tasks t ON t.id=r.task_id
   JOIN users u ON u.id=NEW.member_id AND u.role='USER'
   WHERE r.id=NEW.run_id AND r.closed_at IS NULL AND NEW.taken_at>=r.opened_at
   AND NEW.taken_at<r.reset_at AND t.name=NEW.task_name
   AND NOT EXISTS (SELECT 1 FROM redemptions d JOIN rewards w ON w.id=d.reward_id
    WHERE d.member_id=NEW.member_id AND w.task_id=r.task_id
    AND d.starts_at<=NEW.taken_at AND NEW.taken_at<d.ends_at));
END;

CREATE TRIGGER guard_transition BEFORE UPDATE ON claims BEGIN
 SELECT RAISE(ABORT,'invalid transition') WHERE
  NEW.id<>OLD.id OR NEW.run_id<>OLD.run_id OR NEW.member_id<>OLD.member_id
  OR NEW.task_name<>OLD.task_name OR NEW.taken_at<>OLD.taken_at
  OR NOT ((OLD.state='IN_PROGRESS' AND NEW.state IN ('PENDING','CANCELLED'))
   OR (OLD.state='PENDING' AND NEW.state IN ('DECLINED','APPROVED')
       AND OLD.done_at IS NEW.done_at AND OLD.deadline_at IS NEW.deadline_at)
   OR (OLD.state='DECLINED' AND NEW.state='DECLINED' AND OLD.dismissed_at IS NULL
       AND NEW.dismissed_at IS NOT NULL AND NEW.reviewed_by IS OLD.reviewed_by
       AND OLD.done_at IS NEW.done_at AND OLD.deadline_at IS NEW.deadline_at
       AND OLD.resolved_at IS NEW.resolved_at));
 SELECT RAISE(ABORT,'deadline must precede reset') WHERE NEW.state='PENDING'
   AND NEW.deadline_at>=(SELECT reset_at FROM task_runs WHERE id=OLD.run_id);
 SELECT RAISE(ABORT,'admin required') WHERE OLD.state='PENDING' AND NEW.reviewed_by IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.reviewed_by AND role='ADMIN');
END;

CREATE TRIGGER guard_run BEFORE UPDATE ON task_runs BEGIN
 SELECT RAISE(ABORT,'invalid run update') WHERE
  OLD.closed_at IS NOT NULL OR NEW.task_id<>OLD.task_id OR NEW.opened_at<>OLD.opened_at
  OR NEW.id<>OLD.id OR EXISTS (
   SELECT 1 FROM claims WHERE run_id=OLD.id AND (
    (state IN ('IN_PROGRESS','PENDING','APPROVED') AND NEW.points<>OLD.points)
    OR (state IN ('IN_PROGRESS','PENDING') AND NEW.closed_at IS NOT NULL)
    OR (state='PENDING' AND deadline_at>=NEW.reset_at)
    OR (state='APPROVED' AND resolved_at>=NEW.reset_at)));
END;
CREATE TRIGGER guard_range BEFORE UPDATE OF min_points,max_points ON tasks
 WHEN (NEW.min_points<>OLD.min_points OR NEW.max_points<>OLD.max_points)
 AND EXISTS(SELECT 1 FROM task_runs r JOIN claims c ON c.run_id=r.id
 WHERE r.task_id=OLD.id AND r.closed_at IS NULL AND c.state IN ('IN_PROGRESS','PENDING'))
 BEGIN SELECT RAISE(ABORT,'points locked'); END;

CREATE TRIGGER guard_transfer BEFORE INSERT ON point_transfers BEGIN
 SELECT RAISE(ABORT,'invalid transfer roles') WHERE
  (SELECT count(*) FROM users WHERE id IN(NEW.from_id,NEW.to_id) AND role='USER')<>2
  OR NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.admin_id AND role='ADMIN');
END;

CREATE TRIGGER guard_redeem BEFORE INSERT ON redemptions BEGIN
 SELECT RAISE(ABORT,'reward unavailable') WHERE NOT EXISTS(
  SELECT 1 FROM rewards w JOIN users u ON u.id=NEW.member_id AND u.role='USER'
  WHERE w.id=NEW.reward_id AND w.cost=NEW.cost AND w.days=NEW.days
  AND NOT EXISTS(SELECT 1 FROM task_runs r JOIN claims c ON c.run_id=r.id
   WHERE r.task_id=w.task_id AND c.member_id=NEW.member_id AND c.state IN ('IN_PROGRESS','PENDING'))
  AND NOT EXISTS(SELECT 1 FROM redemptions d JOIN rewards other ON other.id=d.reward_id
   WHERE other.task_id=w.task_id AND d.member_id=NEW.member_id
   AND (d.starts_at IS NULL OR d.ends_at>NEW.redeemed_at)));
 SELECT RAISE(ABORT,'insufficient points') WHERE NEW.cost>
  (SELECT coalesce(sum(delta),0) FROM point_ledger WHERE member_id=NEW.member_id);
END;

-- Worker tính mốc bắt đầu và kết thúc theo quyết định tại mục 3.4.
CREATE TRIGGER guard_activate BEFORE UPDATE ON redemptions
 WHEN OLD.starts_at IS NOT NULL OR NEW.starts_at IS NULL OR NEW.id<>OLD.id
 OR NEW.reward_id<>OLD.reward_id OR NEW.member_id<>OLD.member_id OR NEW.cost<>OLD.cost
 OR NEW.days<>OLD.days OR NEW.redeemed_at<>OLD.redeemed_at OR NEW.request_id<>OLD.request_id
 BEGIN SELECT RAISE(ABORT,'only activation is allowed'); END;
CREATE TRIGGER reward_task_fixed BEFORE UPDATE OF task_id ON rewards
 WHEN NEW.task_id<>OLD.task_id BEGIN SELECT RAISE(ABORT,'immutable reward task'); END;
CREATE TRIGGER keep_transfer BEFORE UPDATE ON point_transfers
 BEGIN SELECT RAISE(ABORT,'immutable transfer'); END;
CREATE TRIGGER no_transfer_delete BEFORE DELETE ON point_transfers
 BEGIN SELECT RAISE(ABORT,'immutable transfer'); END;
CREATE TRIGGER no_redeem_delete BEFORE DELETE ON redemptions
 BEGIN SELECT RAISE(ABORT,'immutable redemption'); END;
CREATE TRIGGER no_claim_delete BEFORE DELETE ON claims
 BEGIN SELECT RAISE(ABORT,'immutable history'); END;
