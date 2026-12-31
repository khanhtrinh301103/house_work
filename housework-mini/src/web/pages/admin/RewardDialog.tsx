import { useState } from 'react';
import type { AdminReward, RewardErrors, RewardTaskOption, RewardUnit } from '../../../shared/contracts';
import { api } from '../../api/client';
import { Dialog } from '../../components/Dialog';
import { useOnce } from '../shared';

type Body = { rewards: AdminReward[]; tasks: RewardTaskOption[] };

// Screen 20, extended for v1.6: unit first, then any number of existing tasks of that cycle (BR-17, BR-18).
export function RewardDialog({ tasks, onClose, onDone }: {
  tasks: RewardTaskOption[]; onClose: () => void; onDone: (body: Body) => void;
}) {
  const [unit, setUnit] = useState<RewardUnit | ''>('');
  const [picked, setPicked] = useState<number[]>([]);
  const [f, setF] = useState({ cost: '', value: '' });
  const [err, setErr] = useState<RewardErrors>({});
  const [dropped, setDropped] = useState('');
  const once = useOnce();
  const options = tasks.filter((t) => t.unit === unit);
  const word = unit === 'WEEK' ? 'tuần' : 'ngày';

  function changeUnit(u: RewardUnit | '') {
    const keep = picked.filter((id) => tasks.find((t) => t.id === id)?.unit === u);
    const lost = picked.length - keep.length;
    setDropped(lost ? `Đã bỏ chọn ${lost} việc không cùng chu kỳ. Hãy chọn lại công việc.` : '');
    setUnit(u); setPicked(keep); setErr((s) => ({ ...s, unit: '', tasks: '' }));
  }
  const toggle = (id: number) => {
    setPicked((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    setErr((s) => ({ ...s, tasks: '' }));
  };
  const set = (k: 'cost' | 'value') => (e: { target: { value: string } }) => {
    const v = e.target.value;
    setF((s) => ({ ...s, [k]: v })); setErr((s) => ({ ...s, [k]: '' }));
  };

  function check(): boolean {
    const e: RewardErrors = {};
    const pos = (v: string) => /^\d+$/.test(v.trim()) && +v > 0;
    if (!unit) e.unit = 'Chọn đơn vị ngày hoặc tuần.';
    else if (!picked.length) e.tasks = 'Chọn ít nhất một công việc.';
    if (!pos(f.cost)) e.cost = 'Nhập số nguyên lớn hơn 0.';
    if (!pos(f.value)) e.value = 'Nhập số nguyên lớn hơn 0.';
    setErr(e);
    return !Object.keys(e).length;
  }

  async function save() {
    if (!check()) return;
    const r = await api<Body>('/admin/rewards', { cost: f.cost.trim(), value: f.value.trim(), unit, taskIds: picked });
    if (r.ok) return onDone(r.data);
    setErr(r.data.errors ?? { tasks: r.data.msg ?? 'Có lỗi. Hãy thử lại.' });
  }

  return (
    <Dialog label="Tạo phần thưởng" small onClose={onClose}>
      <h2>Tạo phần thưởng</h2>
      <div className="field">
        <label htmlFor="hw-main-unit">Đơn vị thời gian miễn</label>
        <select id="hw-main-unit" value={unit} onChange={(e) => changeUnit(e.target.value as RewardUnit | '')}>
          <option value="">Chọn đơn vị</option>
          <option value="DAY">Ngày, cho việc hằng ngày</option>
          <option value="WEEK">Tuần, cho việc hằng tuần</option>
        </select>
        {err.unit && <span className="err" role="alert">{err.unit}</span>}
      </div>
      {dropped && <p className="note amb sm" role="status">{dropped}</p>}
      {unit && (
        <div role="group" aria-labelledby="hw-main-tasks" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span id="hw-main-tasks" style={{ fontWeight: 600, fontSize: 14 }}>Công việc được miễn</span>
          {!options.length && <p className="mute sm">{`Chưa có việc hằng ${word} nào.`}</p>}
          {options.map((t) => (
            <label key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 }}>
              <input type="checkbox" checked={picked.includes(t.id)} onChange={() => toggle(t.id)}
                style={{ width: 20, height: 20, accentColor: 'var(--acc)' }} />
              <span>{t.name}</span>
            </label>
          ))}
          {err.tasks && <span className="err" role="alert">{err.tasks}</span>}
        </div>
      )}
      <div className="g2">
        <div className="field">
          <label htmlFor="hw-main-cost">Số điểm cần đổi</label>
          <input id="hw-main-cost" inputMode="numeric" value={f.cost} onChange={set('cost')} />
          {err.cost && <span className="err" role="alert">{err.cost}</span>}
        </div>
        <div className="field">
          <label htmlFor="hw-main-value">{`Số ${word} miễn`}</label>
          <input id="hw-main-value" inputMode="numeric" value={f.value} onChange={set('value')} />
          {err.value && <span className="err" role="alert">{err.value}</span>}
        </div>
      </div>
      <p className="mute sm">{unit === 'WEEK' ? 'Mỗi tuần miễn tính đúng 7 ngày' : 'Mỗi ngày miễn tính đúng 24 giờ'}, bắt đầu từ lần reset kế tiếp của từng việc. Mỗi phần thưởng chỉ đổi được một lần.</p>
      <div className="acts">
        <button type="button" className="btn sec" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={() => once(save)}>Lưu</button>
      </div>
    </Dialog>
  );
}
