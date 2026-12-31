import { useState } from 'react';
import type { AdminReward, RewardTaskOption } from '../../../shared/contracts';
import { api } from '../../api/client';
import { Confirm } from '../../components/Dialog';
import type { Say } from '../../components/Toast';
import { fmtDT, fmtDuration } from '../../format';
import { useData } from '../shared';
import { RewardDialog } from './RewardDialog';

type Data = { rewards: AdminReward[]; tasks: RewardTaskOption[] };

// Screen 19, v1.6: one reward exempts a list of tasks and can be redeemed once (BR-09).
export function RewardsPage({ say }: { say: Say }) {
  const { data, setData, error } = useData<Data>('/admin/rewards');
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminReward | null>(null);
  const [failed, setFailed] = useState('');
  const list = data?.rewards ?? [];

  async function remove(w: AdminReward) {
    setDeleting(null);
    const r = await api<Data>(`/admin/rewards/${w.id}`, undefined, 'DELETE');
    // A refusal also carries the fresh list, so the page shows who redeemed it.
    const body = r.data as Partial<Data>;
    if (body.rewards && body.tasks) setData({ rewards: body.rewards, tasks: body.tasks });
    setFailed(r.ok ? '' : r.data.msg ?? 'Không xóa được phần thưởng. Hãy thử lại.');
    if (r.ok) say('Đã xóa phần thưởng.');
  }

  return (
    <>
      <div className="row between"><h1>Phần thưởng</h1>
        <button type="button" className="btn" disabled={!data} onClick={() => setCreating(true)}>Tạo phần thưởng</button></div>
      <p className="mute">Mỗi phần thưởng miễn một hoặc nhiều công việc cùng chu kỳ và chỉ đổi được một lần.</p>
      {error && <p className="note bad" role="alert">{error}</p>}
      {failed && <p className="note bad" role="alert">{failed}</p>}
      {data && !list.length && <div className="empty">Chưa có phần thưởng nào.</div>}
      {!!list.length && (
        <div className="panel flush"><table className="t">
          <thead><tr>
            <th scope="col" style={{ width: '46%' }}>Công việc được miễn</th>
            <th scope="col" className="n" style={{ width: '24%' }}>Chi phí</th>
            <th scope="col" className="n" style={{ width: '30%' }}>Thời hạn miễn</th>
          </tr></thead>
          <tbody>{list.map((w) => (
            <tr key={w.id}>
              <th scope="row">
                <span>{w.tasks.join(', ')}</span>
                {w.redeemedBy && <span className="mute sm" style={{ display: 'block', fontWeight: 400 }}>{`Đã đổi: ${w.redeemedBy}, ${fmtDT(w.redeemedAt!)}`}</span>}
                {!w.redeemedBy && <button type="button" className="link" style={{ display: 'block', paddingLeft: 0, color: 'var(--red)' }} aria-label={'Xóa phần thưởng miễn ' + w.tasks.join(', ')} onClick={() => setDeleting(w)}>Xóa</button>}
              </th>
              <td className="n b">{w.cost} điểm</td>
              <td className="n">{fmtDuration(w.value, w.unit)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {deleting && (
        <Confirm
          title="Xóa phần thưởng?" yes="Xóa phần thưởng"
          text={`Phần thưởng miễn ${deleting.tasks.join(', ')}, giá ${deleting.cost} điểm. Không thể khôi phục.`}
          onNo={() => setDeleting(null)} onYes={() => void remove(deleting)}
        />
      )}
      {creating && data && (
        <RewardDialog
          tasks={data.tasks}
          onClose={() => setCreating(false)}
          onDone={(body) => { setData(body); setCreating(false); say('Đã tạo phần thưởng.'); }}
        />
      )}
    </>
  );
}
