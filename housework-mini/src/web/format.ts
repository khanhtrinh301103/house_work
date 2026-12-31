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

// Time left, updated every second: `2 ngày 3 giờ`, `3 giờ 14 phút`, `39 phút 58 giây`.
export function fmtLeft(sec: number): string {
  if (sec <= 0) return '0 giây';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (d) return d + ' ngày' + (h ? ' ' + h + ' giờ' : '');
  if (h) return h + ' giờ ' + two(m) + ' phút';
  if (m) return m + ' phút ' + two(s) + ' giây';
  return s + ' giây';
}

// Negative numbers use the real minus sign U+2212; gains carry a plus sign (DESIGN §2).
export const num = (n: number) => (n < 0 ? '−' + -n : String(n));
export const signed = (n: number) => (n < 0 ? '−' + -n : '+' + n);

// Reward duration: "3 ngày", or with hours for members "3 ngày (72 giờ)", "1 tuần (168 giờ)".
export const fmtDuration = (value: number, unit: 'DAY' | 'WEEK', hours = false) =>
  `${value} ${unit === 'DAY' ? 'ngày' : 'tuần'}` + (hours ? ` (${value * (unit === 'DAY' ? 24 : 168)} giờ)` : '');

export const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export const fmtSchedule = (time: string, weekday: number | null) =>
  (weekday === null ? 'Hằng ngày' : WEEKDAYS[weekday] + ' hằng tuần') + ', ' + time;
