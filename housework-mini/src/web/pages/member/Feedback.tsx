import type { Feedback } from '../../../shared/contracts';
import { api } from '../../api/client';
import { fmtDT } from '../../format';

// Screen 26: shown on Công việc and Việc của tôi until "Đã hiểu".
export function FeedbackNotes({ items, onChange }: { items: Feedback[]; onChange: () => void }) {
  if (!items.length) return null;
  return (
    <div className="col8">{items.map((x) => (
      <div key={x.claimId} className="note bad row between">
        <span>Việc <span className="b">{x.name}</span> bị từ chối lúc {fmtDT(x.at)}. Bạn không được cộng điểm và việc đã mở lại.</span>
        <button type="button" className="btn sec" onClick={() => void api(`/member/feedback/${x.claimId}/dismiss`, {}).then(onChange)}>Đã hiểu</button>
      </div>
    ))}</div>
  );
}
