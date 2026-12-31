import { useRef, useState } from 'react';
import type { HistoryFilter, HistoryResponse, OverviewResponse, TaskStatus } from '../../../shared/contracts';
import { fmtDT, fmtLeft, num, signed } from '../../format';
import { STATUS_LABEL, useData, useNow } from '../shared';

type Go = (page: 'tasks' | 'approvals' | 'members') => void;
const STATUSES: TaskStatus[] = ['available', 'in_progress', 'pending', 'completed'];
const STEP = 50;

// Screen 05, plus the work history of every finished cycle.
export function OverviewPage({ go }: { go: Go }) {
  const { data, error } = useData<OverviewResponse>('/admin/overview');
  const now = useNow(data?.now);
  const history = useRef<HTMLElement>(null);
  const next = [...(data?.tasks ?? [])].sort((a, b) => a.nextReset - b.nextReset).slice(0, 5);

  return (
    <>
      <div className="row between"><h1>Tổng quan</h1>{data && <span className="mute sm">Giờ Việt Nam: {fmtDT(now)}</span>}</div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {data && (
        <>
          <div className="stats">
            <button type="button" className="stat" onClick={() => go('tasks')}><b>{data.tasks.length}</b><span className="b">Tổng số việc</span></button>
            {STATUSES.map((s) => (
              <button key={s} type="button" className="stat" onClick={() => go(s === 'pending' ? 'approvals' : 'tasks')}>
                <b>{data.tasks.filter((t) => t.status === s).length}</b><span className={'chip ' + s}>{STATUS_LABEL[s]}</span>
              </button>
            ))}
          </div>
          <div className="three">
            <section className="panel">
              <div className="row between"><h2>Hoàn thành gần đây</h2>
                <button type="button" className="link sm" onClick={() => history.current?.scrollIntoView({ block: 'start' })}>Xem lịch sử</button></div>
              {!data.recent.length && <p className="mute">Chưa có việc nào hoàn thành.</p>}
              <ul className="list">{data.recent.map((r) => (
                <li key={r.runId}><div className="col4" style={{ gap: 0 }}><span className="b">{r.name}</span><span className="mute sm">{r.member}, {fmtDT(r.at)}</span></div>
                  <span className="b pos">{signed(r.points!)}</span></li>
              ))}</ul>
            </section>
            <section className="panel">
              <div className="row between"><h2>Số dư điểm</h2><button type="button" className="link sm" onClick={() => go('members')}>Xem thành viên</button></div>
              {!data.members.length && <p className="mute">Chưa có thành viên nào đăng ký.</p>}
              <ul className="list">{data.members.map((m) => (
                <li key={m.id}><span className="b">{m.username}</span><span className={'b' + (m.balance < 0 ? ' neg' : '')}>{num(m.balance)} điểm</span></li>
              ))}</ul>
            </section>
            <section className="panel">
              <div className="row between"><h2>Kỳ reset sắp tới</h2><button type="button" className="link sm" onClick={() => go('tasks')}>Xem công việc</button></div>
              {!next.length && <p className="mute">Chưa có công việc nào.</p>}
              <ul className="list">{next.map((t) => (
                <li key={t.id}><div className="col4" style={{ gap: 0 }}><span className="b">{t.name}</span><span className="mute sm">{fmtDT(t.nextReset)}</span></div>
                  <span className="mute sm" style={{ textAlign: 'right' }}>còn {fmtLeft(t.nextReset - now)}</span></li>
              ))}</ul>
            </section>
          </div>
        </>
      )}
      <History ref={history} />
    </>
  );
}

function History({ ref }: { ref: React.Ref<HTMLElement> }) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  return (
    <section ref={ref} className="panel flush">
      <div className="row between" style={{ padding: '16px 18px 10px' }}>
        <h2>Lịch sử công việc</h2>
        <div className="field" style={{ width: 'auto' }}>
          <select aria-label="Lọc lịch sử" value={filter} onChange={(e) => setFilter(e.target.value as HistoryFilter)}>
            <option value="all">Tất cả</option><option value="done">Hoàn thành</option><option value="undone">Chưa hoàn thành</option>
          </select>
        </div>
      </div>
      {/* key: a late answer for the previous filter can never fill the new list */}
      <HistoryRows key={filter} filter={filter} />
    </section>
  );
}

function HistoryRows({ filter }: { filter: HistoryFilter }) {
  const [limit, setLimit] = useState(STEP);
  const { data, error } = useData<HistoryResponse>(`/admin/history?status=${filter}&limit=${limit}`);
  if (error) return <p className="note bad" role="alert" style={{ margin: '0 18px 18px' }}>{error}</p>;
  if (!data) return null;
  if (!data.rows.length) return <p className="mute" style={{ padding: '4px 18px 20px' }}>Chưa có lịch sử nào.</p>;
  return (
    <>
      <table className="t">
        <thead><tr>
          <th scope="col" style={{ width: '48%' }}>Công việc</th><th scope="col" style={{ width: '36%' }}>Kết quả</th><th scope="col" className="n" style={{ width: '16%' }}>Điểm</th>
        </tr></thead>
        <tbody>{data.rows.map((r) => (
          <tr key={r.runId}>
            <th scope="row">{r.name}{r.deleted && <span className="mute sm" style={{ fontWeight: 400 }}> (đã xóa)</span>}
              <span className="mute sm" style={{ display: 'block', fontWeight: 400 }}>{r.member && r.member + ', '}{fmtDT(r.at)}</span></th>
            <td><span className={'chip ' + (r.done ? 'completed' : 'available')}>{r.done ? 'Hoàn thành' : 'Chưa hoàn thành'}</span></td>
            <td className="n">{r.done ? <span className="b pos">{signed(r.points!)}</span> : '0'}</td>
          </tr>
        ))}</tbody>
      </table>
      {data.more && limit < 1000 && <div style={{ padding: 18 }}><button type="button" className="btn sec" onClick={() => setLimit(limit + STEP)}>Xem thêm</button></div>}
    </>
  );
}
