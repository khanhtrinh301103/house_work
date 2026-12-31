import { useState } from 'react';
import type { Feedback, MemberTask } from '../../../shared/contracts';
import { api } from '../../api/client';
import { Confirm } from '../../components/Dialog';
import type { Say } from '../../components/Toast';
import { fmtDT } from '../../format';
import { STATUS_LABEL, useData, useOnce } from '../shared';
import { FeedbackNotes } from './Feedback';

type Body = { tasks: MemberTask[]; feedback: Feedback[] };

// Screens 21, 25, 26. No point value is ever shown or received here (BR-02).
export function ChoresPage({ say }: { say: Say }) {
  const { data, setData, error, load } = useData<Body>('/member/tasks');
  const [cancelling, setCancelling] = useState<MemberTask | null>(null);
  const once = useOnce();

  async function act(t: MemberTask, verb: 'take' | 'cancel' | 'done', ok: string) {
    const r = await api<Body>(`/member/tasks/${t.id}/${verb}`, {});
    const body = r.data as Partial<Body>;
    if (body.tasks) setData({ tasks: body.tasks, feedback: body.feedback ?? [] });   // conflicts also return the fresh list
    say(r.ok ? ok : r.data.msg ?? 'Có lỗi. Hãy thử lại.', !r.ok);
  }

  const list = data?.tasks;
  return (
    <>
      <FeedbackNotes items={data?.feedback ?? []} onChange={() => void load()} />
      <div className="col4"><h1>Công việc</h1><p className="mute">Điểm của mỗi việc chỉ hiện sau khi việc được duyệt hoàn thành.</p></div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {list && !list.length && <div className="empty">Chưa có công việc nào.</div>}
      <div className="cards">{(list ?? []).map((t) => {
        const info =
          t.status === 'in_progress' && !t.mine ? 'Việc này đang có người làm.' :
          t.status === 'pending' ? 'Đang chờ duyệt. Điểm chưa được cộng.' :
          t.status === 'completed' ? `Việc sẽ mở lại sau kỳ reset lúc ${fmtDT(t.nextReset)}.` : '';
        return (
          <article key={t.id} className="card">
            <div className="row between"><h3>{t.name}</h3><span className={'chip ' + t.status}>{STATUS_LABEL[t.status]}</span></div>
            {t.holder && <p className="mute">Người nhận: <span className="b" style={{ color: '#26262b' }}>{t.holder + (t.mine ? ' (bạn)' : '')}</span></p>}
            {info && <p className="mute sm">{info}</p>}
            {t.exempt && t.status === 'available' && (
              <p className="note ok sm">{`Bạn được miễn việc này từ ${fmtDT(t.exempt.from)} đến ${fmtDT(t.exempt.to)} nên không thể nhận.`}</p>
            )}
            <div className="foot">
              {t.status === 'available' && (
                <button type="button" className="btn" disabled={!!t.exempt} onClick={() => once(() => act(t, 'take', `Bạn đã nhận việc ${t.name}.`))}>Nhận việc</button>
              )}
              {t.mine && t.status === 'in_progress' && (
                <div className="acts">
                  <button type="button" className="btn" onClick={() => once(() => act(t, 'done', 'Đã báo hoàn thành. Việc đang chờ duyệt.'))}>Hoàn thành</button>
                  <button type="button" className="btn sec" onClick={() => setCancelling(t)}>Hủy nhận việc</button>
                </div>
              )}
            </div>
          </article>
        );
      })}</div>
      {cancelling && (
        <Confirm
          title={`Hủy nhận việc ${cancelling.name}?`}
          text="Việc sẽ trở về Còn trống để người khác có thể nhận. Bạn không được cộng điểm."
          yes="Hủy nhận việc"
          onNo={() => setCancelling(null)}
          onYes={() => once(async () => { const t = cancelling; setCancelling(null); await act(t, 'cancel', 'Đã hủy nhận việc.'); })}
        />
      )}
    </>
  );
}
