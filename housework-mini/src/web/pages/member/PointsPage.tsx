import type { LedgerKind, PointsResponse } from '../../../shared/contracts';
import { fmtDT, num, signed } from '../../format';
import { useData } from '../shared';

const KIND: Record<LedgerKind, string> = { EARN: 'Hoàn thành việc', OUT: 'Bị trừ điểm', IN: 'Nhận điểm', REDEEM: 'Đổi thưởng' };

// Screens 27-28: the member's own balance and ledger only (FR-10).
export function PointsPage() {
  const { data, error } = useData<PointsResponse>('/member/points');
  const neg = !!data && data.balance < 0;
  return (
    <>
      <h1>Quỹ điểm</h1>
      {error && <p className="note bad" role="alert">{error}</p>}
      {data && (
        <>
          <div className="panel col4">
            <span className="mute">Số dư hiện tại</span>
            <span className={'bal' + (neg ? ' neg' : '')}>{num(data.balance)}</span>
            {neg && <p>Số dư âm sẽ được bù bằng điểm từ những việc bạn hoàn thành tiếp theo.</p>}
          </div>
          <section className="col8"><h2>Lịch sử điểm</h2>
            {!data.history.length && <div className="empty">Chưa có giao dịch điểm nào.</div>}
            {!!data.history.length && (
              <div className="panel" style={{ padding: '6px 18px 16px' }}><ul className="list">{data.history.map((x, i) => (
                <li key={i}>
                  <div className="col4" style={{ gap: 0 }}><span className="b">{x.title}</span><span className="mute sm">{KIND[x.kind]}, {fmtDT(x.at)}</span></div>
                  <span className={'b ' + (x.delta < 0 ? 'neg' : 'pos')}>{signed(x.delta)}</span>
                </li>
              ))}</ul></div>
            )}
          </section>
        </>
      )}
    </>
  );
}
