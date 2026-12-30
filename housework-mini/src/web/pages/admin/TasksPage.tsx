import { useState } from 'react';
import type { AdminTask } from '../../../shared/contracts';
import type { Say } from '../../components/Toast';
import { fmtDT, fmtMinutes, fmtSchedule } from '../../format';
import { STATUS_LABEL, useList } from '../shared';
import { TaskDialog } from './TaskDialog';

// Screen 06: 10-column table from 1180 px (.wide), cards below (.narrow).
export function TasksPage({ say }: { say: Say }) {
  const { list, setList, error } = useList<AdminTask>('/admin/tasks');
  const [editing, setEditing] = useState<AdminTask | null | undefined>(undefined);   // null = new task

  const rows = (list ?? []).map((t) => ({
    t, who: t.holder ?? 'Chưa có', schedule: fmtSchedule(t.resetTime, t.resetWeekday), next: fmtDT(t.nextReset),
    auto: fmtMinutes(t.waitMinutes), chip: <span className={'chip ' + t.status}>{STATUS_LABEL[t.status]}</span>,
  }));

  return (
    <>
      <div className="row between"><h1>Công việc</h1><button type="button" className="btn" onClick={() => setEditing(null)}>Tạo công việc</button></div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {list && !list.length && <div className="empty">Chưa có công việc nào. Hãy tạo công việc đầu tiên.</div>}
      {!!rows.length && (
        <>
          <div className="panel flush wide"><table className="t">
            <thead><tr>
              <th scope="col" style={{ width: '14%' }}>Công việc</th><th scope="col" className="n" style={{ width: '6%' }}>Điểm</th>
              <th scope="col" className="n" style={{ width: '7%' }}>Tối thiểu</th><th scope="col" className="n" style={{ width: '6%' }}>Tối đa</th>
              <th scope="col" style={{ width: '13%' }}>Trạng thái</th><th scope="col" style={{ width: '9%' }}>Người nhận</th>
              <th scope="col" style={{ width: '14%' }}>Chu kỳ reset</th><th scope="col" style={{ width: '12%' }}>Reset kế tiếp</th>
              <th scope="col" style={{ width: '10%' }}>Chờ tự duyệt</th><th scope="col" style={{ width: '9%' }}><span>Thao tác</span></th>
            </tr></thead>
            <tbody>{rows.map(({ t, who, schedule, next, auto, chip }) => (
              <tr key={t.id}>
                <th scope="row">{t.name}</th><td className="n b">{t.points}</td><td className="n">{t.min}</td><td className="n">{t.max}</td>
                <td>{chip}</td><td>{who}</td><td>{schedule}</td><td>{next}</td><td>{auto}</td>
                <td><button type="button" className="link" aria-label={'Sửa ' + t.name} onClick={() => setEditing(t)}>Sửa</button></td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className="cards narrow">{rows.map(({ t, who, schedule, next, auto, chip }) => (
            <article key={t.id} className="card">
              <div className="row between"><h3>{t.name}</h3>{chip}</div>
              <dl className="facts">
                <div><dt>Điểm hiện tại</dt><dd className="b">{t.points}</dd></div><div><dt>Tối thiểu / Tối đa</dt><dd>{t.min} / {t.max}</dd></div>
                <div><dt>Người nhận</dt><dd>{who}</dd></div><div><dt>Chờ tự duyệt</dt><dd>{auto}</dd></div>
                <div><dt>Chu kỳ reset</dt><dd>{schedule}</dd></div><div><dt>Reset kế tiếp</dt><dd>{next}</dd></div>
              </dl>
              <div className="foot"><button type="button" className="btn sec" aria-label={'Sửa ' + t.name} onClick={() => setEditing(t)}>Sửa</button></div>
            </article>
          ))}</div>
        </>
      )}
      {editing !== undefined && (
        <TaskDialog
          key={editing?.id ?? 'new'} task={editing}
          onClose={() => setEditing(undefined)}
          onSaved={(tasks, msg) => { setList(tasks); setEditing(undefined); say(msg); }}
        />
      )}
    </>
  );
}
