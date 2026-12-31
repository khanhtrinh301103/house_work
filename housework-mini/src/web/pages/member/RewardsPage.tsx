import { useState } from 'react';
import type { MemberReward, MyRedemption, RewardsResponse } from '../../../shared/contracts';
import { api } from '../../api/client';
import { Dialog } from '../../components/Dialog';
import type { Say } from '../../components/Toast';
import { fmtDT, fmtDuration, fmtLeft, num } from '../../format';
import { useData, useNow, useOnce } from '../shared';

// Per task window, each from its own next reset (BR-19).
function windowLine(t: MyRedemption['tasks'][number], now: number): string {
  if (now < t.startsAt) return `${t.name}: bắt đầu khi việc reset lúc ${fmtDT(t.startsAt)}, đến ${fmtDT(t.endsAt)}.`;
  if (now < t.endsAt) return `${t.name}: từ ${fmtDT(t.startsAt)} đến ${fmtDT(t.endsAt)}. Còn ${fmtLeft(t.endsAt - now)}.`;
  return `${t.name}: đã hết miễn lúc ${fmtDT(t.endsAt)}.`;
}
function chipOf(d: MyRedemption, now: number): [string, string] {
  if (d.tasks.some((t) => t.startsAt <= now && now < t.endsAt)) return ['active', 'Đang miễn'];
  if (d.tasks.some((t) => now < t.startsAt)) return ['waiting', 'Chờ kích hoạt'];
  return ['', 'Đã hết hạn'];
}

// Screens 29-30, v1.6: one price for the whole task list; once redeemed, nobody can redeem it again (BR-09).
export function RewardsPage({ say }: { say: Say }) {
  const { data, setData, error } = useData<RewardsResponse>('/member/rewards');
  const [asking, setAsking] = useState<{ reward: MemberReward; requestId: string } | null>(null);
  const now = useNow(data?.now);
  const once = useOnce();

  async function redeem() {
    const { reward, requestId } = asking!;
    const r = await api<RewardsResponse>(`/member/rewards/${reward.id}/redeem`, { requestId });
    setAsking(null);
    if ((r.data as Partial<RewardsResponse>).rewards) setData(r.data as RewardsResponse);   // conflicts also return fresh state
    say(r.ok ? `Đã đổi thưởng miễn ${reward.tasks.join(', ')}.` : r.data.msg ?? 'Có lỗi. Hãy thử lại.', !r.ok);
  }

  const mine = data?.mine ?? [];
  const list = data?.rewards ?? [];
  return (
    <>
      <div className="row between"><h1>Phần thưởng</h1>
        {data && <span>Số dư: <span className={'b' + (data.balance < 0 ? ' neg' : '')}>{num(data.balance)} điểm</span></span>}</div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {!!mine.length && (
        <section className="col8"><h2>Phần thưởng đã đổi</h2><div className="cards">{mine.map((d) => {
          const [cls, label] = chipOf(d, now);
          return (
            <article key={d.id} className="card">
              <div className="row between"><h3>Miễn {d.tasks.map((t) => t.name).join(', ')}</h3><span className={'chip ' + cls}>{label}</span></div>
              {d.tasks.map((t) => <p key={t.name} className="sm">{windowLine(t, now)}</p>)}
              <p className="mute sm">{`Đổi lúc ${fmtDT(d.redeemedAt)}, ${d.cost} điểm cho ${fmtDuration(d.value, d.unit)}`}</p>
            </article>
          );
        })}</div></section>
      )}
      <section className="col8"><h2>Có thể đổi</h2>
        {data && !list.length && <div className="empty">Chưa có phần thưởng nào.</div>}
        <div className="cards">{list.map((w) => (
          <article key={w.id} className="card">
            <h3>Miễn {w.tasks.join(', ')}</h3>
            <dl className="facts">
              <div><dt>Chi phí</dt><dd className="b">{w.cost} điểm</dd></div>
              <div><dt>Thời hạn miễn</dt><dd className="b">{fmtDuration(w.value, w.unit, true)}</dd></div>
            </dl>
            <div className="foot">
              {w.block && <p className="err">{w.block}</p>}
              <button type="button" className="btn" disabled={w.taken || !!w.block}
                onClick={() => setAsking({ reward: w, requestId: crypto.randomUUID() })}>{w.taken ? 'Đã có người đổi' : 'Đổi thưởng'}</button>
            </div>
          </article>
        ))}</div>
      </section>
      {asking && data && (() => {
        const w = asking.reward;
        const title = `Đổi thưởng miễn ${w.tasks.join(', ')}?`;
        return (
          <Dialog label={title} small alert onClose={() => setAsking(null)}>
            <h2>{title}</h2>
            <p>{`Bạn dùng ${w.cost} điểm để được miễn ${fmtDuration(w.value, w.unit, true)} cho ${w.tasks.length > 1 ? 'mỗi việc' : 'việc này'}. ` +
              `Mỗi việc bắt đầu được miễn từ lần reset kế tiếp của chính việc đó. Số dư sau khi đổi: ${num(data.balance - w.cost)} điểm.`}</p>
            <div className="acts">
              <button type="button" className="btn sec" onClick={() => setAsking(null)}>Quay lại</button>
              <button type="button" className="btn" onClick={() => once(redeem)}>Đổi thưởng</button>
            </div>
          </Dialog>
        );
      })()}
    </>
  );
}
