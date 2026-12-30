import { useState } from 'react';
import type { AdminTask, TaskErrors, TaskInput } from '../../../shared/contracts';
import { api } from '../../api/client';
import { Dialog } from '../../components/Dialog';

const EMPTY: TaskInput = { name: '', points: '', min: '', max: '', type: 'daily', weekday: '1', time: '', auto: '', unit: 'h' };

const fromTask = (t: AdminTask): TaskInput => {
  const hours = t.waitMinutes % 60 === 0;
  return {
    name: t.name, points: String(t.points), min: String(t.min), max: String(t.max),
    type: t.resetWeekday === null ? 'daily' : 'weekly', weekday: String(t.resetWeekday ?? 1), time: t.resetTime,
    auto: String(hours ? t.waitMinutes / 60 : t.waitMinutes), unit: hours ? 'h' : 'm',
  };
};

// Screens 07 (create), 08 (field errors), 09 (edit with locked points).
export function TaskDialog({ task, onClose, onSaved }: {
  task: AdminTask | null; onClose: () => void; onSaved: (tasks: AdminTask[], msg: string) => void;
}) {
  const [f, setF] = useState<TaskInput>(task ? fromTask(task) : EMPTY);
  const [err, setErr] = useState<TaskErrors>({});
  const [formMsg, setFormMsg] = useState('');
  const held = task?.status === 'in_progress' || task?.status === 'pending';
  const pointsLocked = held || task?.status === 'completed';
  const lockText = !task ? '' :
    task.status === 'in_progress' ? `Không thể sửa điểm vì ${task.holder} đang làm việc này.` :
    task.status === 'pending' ? `Không thể sửa điểm vì ${task.holder} đã làm xong và đang chờ duyệt.` :
    task.status === 'completed' ? 'Không thể sửa điểm vì việc đã hoàn thành trong kỳ này.' : '';

  const set = (k: keyof TaskInput) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    setF((s) => ({ ...s, [k]: v }));
    setErr((s) => ({ ...s, [k]: '' }));
  };
  const field = (k: keyof TaskInput, label: string, locked = false) => (
    <div className="field">
      <label htmlFor={`hw-main-${k}`}>{label}</label>
      <input id={`hw-main-${k}`} inputMode="numeric" disabled={locked} value={f[k]} onChange={set(k)} />
      {err[k] && <span className="err" role="alert">{err[k]}</span>}
    </div>
  );

  async function save() {
    const r = task
      ? await api<{ tasks: AdminTask[] }>(`/admin/tasks/${task.id}`, f, 'PUT')
      : await api<{ tasks: AdminTask[] }>('/admin/tasks', f);
    if (r.ok) return onSaved(r.data.tasks, task ? 'Đã lưu thay đổi.' : 'Đã tạo công việc.');
    setErr(r.data.errors ?? {});
    setFormMsg(r.data.msg ?? '');
  }

  const title = task ? 'Sửa công việc' : 'Tạo công việc';
  return (
    <Dialog label={title} onClose={onClose}>
      <h2>{title}</h2>
      {formMsg && <p className="note bad" role="alert">{formMsg}</p>}
      <div className="field">
        <label htmlFor="hw-main-name">Tên công việc</label>
        <input id="hw-main-name" value={f.name} onChange={set('name')} />
        {err.name && <span className="err" role="alert">{err.name}</span>}
      </div>
      {lockText && <p className="note amb">{lockText}</p>}
      <div className="g3">
        {field('points', task ? 'Điểm hiện tại' : 'Điểm ban đầu', pointsLocked)}
        {field('min', 'Tối thiểu', held)}
        {field('max', 'Tối đa', held)}
      </div>
      <p className="mute sm">Mỗi kỳ reset, điểm được chọn ngẫu nhiên trong khoảng tối thiểu đến tối đa.</p>
      <div className="g2">
        <div className="field">
          <label htmlFor="hw-main-type">Chu kỳ reset</label>
          <select id="hw-main-type" value={f.type} onChange={set('type')}><option value="daily">Hằng ngày</option><option value="weekly">Hằng tuần</option></select>
          {err.type && <span className="err" role="alert">{err.type}</span>}
        </div>
        <div className="field">
          <label htmlFor="hw-main-time">Giờ reset (giờ Việt Nam)</label>
          <input id="hw-main-time" type="time" value={f.time} onChange={set('time')} />
          {err.time && <span className="err" role="alert">{err.time}</span>}
        </div>
        {f.type === 'weekly' && (
          <div className="field">
            <label htmlFor="hw-main-weekday">Ngày reset trong tuần</label>
            <select id="hw-main-weekday" value={f.weekday} onChange={set('weekday')}>
              <option value="1">Thứ hai</option><option value="2">Thứ ba</option><option value="3">Thứ tư</option><option value="4">Thứ năm</option>
              <option value="5">Thứ sáu</option><option value="6">Thứ bảy</option><option value="0">Chủ nhật</option>
            </select>
            {err.weekday && <span className="err" role="alert">{err.weekday}</span>}
          </div>
        )}
      </div>
      <div className="g2">
        <div className="field">
          <label htmlFor="hw-main-auto">Thời gian chờ tự duyệt</label>
          <input id="hw-main-auto" inputMode="numeric" value={f.auto} onChange={set('auto')} />
        </div>
        <div className="field">
          <label htmlFor="hw-main-unit">Đơn vị</label>
          <select id="hw-main-unit" value={f.unit} onChange={set('unit')}><option value="h">Giờ</option><option value="m">Phút</option></select>
        </div>
      </div>
      {err.auto && <span className="err" role="alert" style={{ marginTop: -10 }}>{err.auto}</span>}
      <div className="acts">
        <button type="button" className="btn sec" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={() => void save()}>Lưu</button>
      </div>
    </Dialog>
  );
}
