import { useState } from 'react';
import type { PendingItem } from '../../../shared/contracts';
import { api } from '../../api/client';
import { Confirm } from '../../components/Dialog';
import type { Say } from '../../components/Toast';
import { fmtDT, fmtLeft } from '../../format';
import { useNow, useOnce } from '../shared';

export type Approvals = { now: number; tasks: PendingItem[] };

// Screens 10-13. The list lives in Shell so the nav badge shares it.
export function ApprovalsPage({ data, setData, error, say }: {
  data: Approvals | null; setData: (d: Approvals) => void; error: string; say: Say;
}) {
  const now = useNow(data?.now);
  const once = useOnce();
  const [declining, setDeclining] = useState<PendingItem | null>(null);

  async function act(p: PendingItem, verb: 'approve' | 'decline') {
    const r = await api<Approvals & { result: { member: string; points: number } }>(`/admin/approvals/${p.claimId}/${verb}`, {});
    const d = r.data as Partial<Approvals>;
    if (d.tasks && d.now) setData({ now: d.now, tasks: d.tasks });
    if (!r.ok) return say(r.data.msg ?? 'Có lỗi. Hãy thử lại.', true);
    say(verb === 'approve' ? `Đã duyệt. ${r.data.result.member} được cộng ${r.data.result.points} điểm.` : 'Đã từ chối. Việc đã mở lại.');
  }

  const list = data?.tasks ?? [];
  return (
    <>
      <h1>Chờ duyệt</h1>
      {error && <p className="note bad" role="alert">{error}</p>}
      {data && !list.length && <div className="empty">Không có việc nào đang chờ duyệt.</div>}
      <div className="cards">{list.map((p) => (
        <article key={p.claimId} className="card">
          <div className="row between"><h3>{p.name}</h3><span className="chip pending">Chờ duyệt</span></div>
          <dl className="facts">
            <div><dt>Thành viên</dt><dd className="b">{p.member}</dd></div><div><dt>Điểm của việc</dt><dd className="b">{p.points} điểm</dd></div>
            <div><dt>Báo hoàn thành</dt><dd>{fmtDT(p.doneAt)}</dd></div><div><dt>Hạn tự duyệt</dt><dd>{fmtDT(p.deadline)}</dd></div>
          </dl>
          <p>Tự duyệt sau <span className="b">{fmtLeft(p.deadline - now)}</span></p>
          <div className="foot"><div className="acts">
            <button type="button" className="btn" onClick={() => once(() => act(p, 'approve'))}>Duyệt</button>
            <button type="button" className="btn bad" onClick={() => setDeclining(p)}>Từ chối</button>
          </div></div>
        </article>
      ))}</div>
      {declining && (
        <Confirm
          title={`Từ chối việc ${declining.name}?`}
          text={`${declining.member} sẽ không được cộng điểm. Việc trở về Còn trống để mọi người có thể nhận lại.`}
          yes="Từ chối"
          onNo={() => setDeclining(null)}
          onYes={() => once(async () => { const p = declining; setDeclining(null); await act(p, 'decline'); })}
        />
      )}
    </>
  );
}
