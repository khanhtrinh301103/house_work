// Display formats from document/housework-design (hw-core.js). All times are Vietnam time (UTC+7).
const two = (n: number) => String(n).padStart(2, '0');
const vn = (sec: number) => new Date((sec + 7 * 3600) * 1000);

export const fmtDate = (s: number) => { const d = vn(s); return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
export const fmtTime = (s: number) => { const d = vn(s); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
export const fmtDT = (s: number) => `${fmtTime(s)}, ${fmtDate(s)}`;

export function fmtMinutes(n: number): string {
  const h = Math.floor(n / 60), m = n % 60;
  return (h ? h + ' giờ' : '') + (h && m ? ' ' : '') + (m || !h ? m + ' phút' : '');
}

export const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export const fmtSchedule = (time: string, weekday: number | null) =>
  (weekday === null ? 'Hằng ngày' : WEEKDAYS[weekday] + ' hằng tuần') + ', ' + time;
