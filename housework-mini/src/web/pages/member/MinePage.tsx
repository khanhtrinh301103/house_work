import { useState } from 'react';
import type { MineResponse } from '../../../shared/contracts';
import { api } from '../../api/client';
import { Confirm } from '../../components/Dialog';
import type { Say } from '../../components/Toast';
import { fmtDT, fmtLeft } from '../../format';
import { useData, useNow, useOnce } from '../shared';
import { FeedbackNotes } from './Feedback';

// Screens 23-24. Points appear only for the member's own approved completions.
export function MinePage({ say, goChores }: { say: Say; goChores: () => void }) {
  const { data, error, load } = useData<MineResponse>('/member/mine');
  const now = useNow(data?.now);
  const once = useOnce();
  const [cancelling, setCancelling] = useState<{ taskId: number; name: string } | null>(null);

  async function act(taskId: number, verb: 'cancel' | 'done', ok: string) {
    const r = await api(`/member/tasks/${taskId}/${verb}`, {});
    say(r.ok ? ok : r.data.msg ?? 'Có lỗi. Hãy thử lại.', !r.ok);
    await load();
  }

  return (
    <>
      <FeedbackNotes items={data?.feedback ?? []} onChange={() => void load()} />
      <h1>Việc của tôi</h1>
      {error && <p className="note bad" role="alert">{error}</p>}
      {data && (
        <>
          <section className="col8"><h2>Đang làm</h2>
            {!data.doing.length && <div className="empty">Bạn chưa nhận việc nào. <button type="button" className="link" onClick={goChores}>Chọn việc để làm</button></div>}
            <div className="cards">{data.doing.map((t) => (
              <article key={t.taskId} className="card">
                <div className="row between"><h3>{t.name}</h3><span className="chip in_progress">Đang làm</span></div>
                <p className="mute sm">Nhận lúc {fmtDT(t.takenAt)}</p>
                <div className="foot"><div className="acts">
                  <button type="button" className="btn" onClick={() => once(() => act(t.taskId, 'done', 'Đã báo hoàn thành. Việc đang chờ duyệt.'))}>Hoàn thành</button>
                  <button type="button" className="btn sec" onClick={() => setCancelling(t)}>Hủy nhận việc</button>
                </div></div>
              </article>
            ))}</div>
          </section>
          <section className="col8"><h2>Chờ duyệt</h2>
            {!data.waiting.length && <div className="empty">Không có việc nào chờ duyệt.</div>}
            <div className="cards">{data.waiting.map((t) => (
              <article key={t.taskId} className="card">
                <div className="row between"><h3>{t.name}</h3><span className="chip pending">Chờ duyệt</span></div>
                <p className="mute sm">Báo hoàn thành lúc {fmtDT(t.doneAt)}</p>
                <p>Tự duyệt sau <span className="b">{fmtLeft(t.deadline - now)}</span></p>
              </article>
            ))}</div>
          </section>
          <section className="col8"><h2>Hoàn thành</h2>
            {!data.finished.length && <div className="empty">Bạn chưa hoàn thành việc nào.</div>}
            {!!data.finished.length && (
              <div className="panel" style={{ padding: '6px 18px 16px' }}><ul className="list">{data.finished.map((c) => (
                <li key={c.claimId}>
                  <div className="col4" style={{ gap: 0 }}><span className="b">{c.name}</span><span className="mute sm">{fmtDT(c.at)}</span></div>
                  <span className="b pos">+{c.points} điểm</span>
                </li>
              ))}</ul></div>
            )}
          </section>
        </>
      )}
      {cancelling && (
        <Confirm
          title={`Hủy nhận việc ${cancelling.name}?`}
          text="Việc sẽ trở về Còn trống để người khác có thể nhận. Bạn không được cộng điểm."
          yes="Hủy nhận việc"
          onNo={() => setCancelling(null)}
          onYes={() => once(async () => { const t = cancelling; setCancelling(null); await act(t.taskId, 'cancel', 'Đã hủy nhận việc.'); })}
        />
      )}
    </>
  );
}
