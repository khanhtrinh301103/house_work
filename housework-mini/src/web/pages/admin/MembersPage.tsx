import { useState } from 'react';
import type { CompletedRow, MemberSummary } from '../../../shared/contracts';
import type { Say } from '../../components/Toast';
import { fmtDate, fmtTime, num, signed } from '../../format';
import { useData } from '../shared';
import { TransferDialog } from './TransferDialog';

// Screens 14-15 (members and statistics, FR-04) hosting the point transfer (16-18, FR-05).
export function MembersPage({ say }: { say: Say }) {
  const { data, setData, error } = useData<{ members: MemberSummary[] }>('/admin/members');
  const [sel, setSel] = useState<number | null>(null);          // set by "Xem": below 960 px the history replaces the list
  const [transferring, setTransferring] = useState(false);
  const list = data?.members ?? [];
  const shown = list.find((m) => m.id === sel) ?? list[0];
  const hist = useData<{ rows: CompletedRow[] }>(shown ? `/admin/members/${shown.id}/history` : null);
  const cantTransfer = list.length < 2;
  const bal = (b: number) => <span className={'b' + (b < 0 ? ' neg' : '')}>{num(b)}</span>;

  return (
    <>
      <div className="row between">
        <h1>Thành viên</h1>
        <button type="button" className="btn" disabled={!data || cantTransfer} onClick={() => setTransferring(true)}>Điều chuyển điểm</button>
      </div>
      {data && cantTransfer && <p className="mute sm">Cần ít nhất hai thành viên để điều chuyển điểm.</p>}
      {error && <p className="note bad" role="alert">{error}</p>}
      {data && !list.length && <div className="empty">Chưa có thành viên nào đăng ký.</div>}
      {!!list.length && (
        <div className={'split' + (sel ? ' sel' : '')}>
          <section className="panel flush plist"><table className="t">
            <thead><tr>
              <th scope="col" style={{ width: '34%' }}>Thành viên</th><th scope="col" className="n" style={{ width: '21%' }}>Số dư</th>
              <th scope="col" className="n" style={{ width: '21%' }}>Đã xong</th><th scope="col" style={{ width: '24%' }}><span>Lịch sử</span></th>
            </tr></thead>
            <tbody>{list.map((m) => (
              <tr key={m.id} className={shown?.id === m.id ? 'on' : ''}>
                <th scope="row">{m.username}</th><td className="n">{bal(m.balance)}</td><td className="n">{m.done}</td>
                <td><button type="button" className="link" aria-label={'Xem lịch sử của ' + m.username} onClick={() => setSel(m.id)}>Xem</button></td>
              </tr>
            ))}</tbody>
          </table></section>
          <section className="phist"><div className="col">
            <button type="button" className="link back" onClick={() => setSel(null)}>‹ Tất cả thành viên</button>
            {shown && (
              <div className="panel flush">
                <div className="row between" style={{ padding: '16px 18px 6px' }}>
                  <h2>Việc đã hoàn thành: {shown.username}</h2><span className={'b' + (shown.balance < 0 ? ' neg' : '')}>{num(shown.balance)} điểm</span>
                </div>
                {hist.data && !hist.data.rows.length && <p className="mute" style={{ padding: '10px 18px 20px' }}>Thành viên này chưa hoàn thành việc nào.</p>}
                {!!hist.data?.rows.length && (
                  <table className="t">
                    <thead><tr>
                      <th scope="col" style={{ width: '36%' }}>Công việc</th><th scope="col" style={{ width: '28%' }}>Ngày</th>
                      <th scope="col" style={{ width: '18%' }}>Giờ</th><th scope="col" className="n" style={{ width: '18%' }}>Điểm</th>
                    </tr></thead>
                    <tbody>{hist.data.rows.map((c) => (
                      <tr key={c.claimId}><th scope="row">{c.name}</th><td>{fmtDate(c.at)}</td><td>{fmtTime(c.at)}</td>
                        <td className="n"><span className="b pos">{signed(c.points)}</span></td></tr>
                    ))}</tbody>
                  </table>
                )}
              </div>
            )}
          </div></section>
        </div>
      )}
      {transferring && (
        <TransferDialog
          members={list}
          onClose={() => setTransferring(false)}
          onDone={(members, msg) => { setData({ members }); setTransferring(false); say(msg); }}
        />
      )}
    </>
  );
}
