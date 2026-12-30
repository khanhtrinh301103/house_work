import { useState } from 'react';
import type { MemberSummary, TransferErrors } from '../../../shared/contracts';
import { api } from '../../api/client';
import { Dialog } from '../../components/Dialog';
import { num } from '../../format';
import { useOnce } from '../shared';

// Screens 16 (form), 17 (field errors), 18 (confirmation). "Quay lại" keeps what was typed.
export function TransferDialog({ members, onClose, onDone }: {
  members: MemberSummary[]; onClose: () => void; onDone: (members: MemberSummary[], msg: string) => void;
}) {
  const [f, setF] = useState({ from: '', to: '', amount: '' });
  const [err, setErr] = useState<TransferErrors>({});
  const [formMsg, setFormMsg] = useState('');
  const [confirming, setConfirming] = useState(false);
  // One id per opened dialog: a resent click or retry is applied once (Tech Stack v0.3).
  const [requestId] = useState(() => crypto.randomUUID());
  const once = useOnce();
  const by = (id: string) => members.find((m) => String(m.id) === id);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    setF((s) => ({ ...s, [k]: v }));
    setErr((s) => ({ ...s, [k]: '' }));
  };

  function check(): boolean {
    const e: TransferErrors = {};
    if (!by(f.from)) e.from = 'Chọn thành viên bị trừ điểm.';
    if (!by(f.to)) e.to = 'Chọn thành viên nhận điểm.';
    if (!e.from && !e.to && f.from === f.to) e.to = 'Người nhận phải khác người bị trừ.';
    if (!/^\d+$/.test(f.amount.trim()) || +f.amount <= 0) e.amount = 'Nhập số nguyên lớn hơn 0.';
    setErr(e);
    return !Object.keys(e).length;
  }

  async function send() {
    const r = await api<{ members: MemberSummary[] }>('/admin/transfers', { ...f, amount: f.amount.trim(), requestId });
    if (r.ok) return onDone(r.data.members, `Đã chuyển ${+f.amount} điểm từ ${by(f.from)!.username} sang ${by(f.to)!.username}.`);
    setConfirming(false);
    setErr(r.data.errors ?? {});
    setFormMsg(r.data.msg ?? '');
  }

  if (confirming) {
    const a = by(f.from)!, b = by(f.to)!, n = +f.amount;
    const title = `Chuyển ${n} điểm?`;
    return (
      <Dialog label={title} small alert onClose={() => setConfirming(false)}>
        <h2>{title}</h2>
        <p>{`${a.username}: ${num(a.balance)} còn ${num(a.balance - n)} điểm. ${b.username}: ${num(b.balance)} thành ${num(b.balance + n)} điểm.`}</p>
        <div className="acts">
          <button type="button" className="btn sec" onClick={() => setConfirming(false)}>Quay lại</button>
          <button type="button" className="btn badfill" onClick={() => once(send)}>Chuyển điểm</button>
        </div>
      </Dialog>
    );
  }

  const select = (k: 'from' | 'to', label: string) => (
    <div className="field">
      <label htmlFor={`hw-main-${k}`}>{label}</label>
      <select id={`hw-main-${k}`} value={f[k]} onChange={set(k)}>
        <option value="">Chọn thành viên</option>
        {members.map((m) => <option key={m.id} value={m.id}>{`${m.username} (${num(m.balance)} điểm)`}</option>)}
      </select>
      {err[k] && <span className="err" role="alert">{err[k]}</span>}
    </div>
  );

  return (
    <Dialog label="Điều chuyển điểm" small onClose={onClose}>
      <h2>Điều chuyển điểm</h2>
      <p className="mute">Dùng khi cần xử lý gian lận. Người bị trừ có thể có số dư âm.</p>
      {formMsg && <p className="note bad" role="alert">{formMsg}</p>}
      {select('from', 'Thành viên bị trừ điểm')}
      {select('to', 'Thành viên nhận điểm')}
      <div className="field">
        <label htmlFor="hw-main-amount">Số điểm chuyển</label>
        <input id="hw-main-amount" inputMode="numeric" value={f.amount} onChange={set('amount')} />
        {err.amount && <span className="err" role="alert">{err.amount}</span>}
      </div>
      <div className="acts">
        <button type="button" className="btn sec" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={() => { if (check()) setConfirming(true); }}>Xác nhận</button>
      </div>
    </Dialog>
  );
}
