const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const MONTHS_SHORT = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const MONTHS_FULL = [
  "",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function parseIso(dateStr: string): { y: number; m: number; d: number; utcDay: number } {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, utcDay };
}

export function fmtShortDayDate(dateStr: string): string {
  const { m, d, utcDay } = parseIso(dateStr);
  return `${WEEKDAYS_SHORT[utcDay]}, ${MONTHS_SHORT[m]} ${d}`;
}

export function fmtFullDayDate(dateStr: string): string {
  const { m, d, utcDay } = parseIso(dateStr);
  return `${WEEKDAYS_FULL[utcDay]}, ${MONTHS_SHORT[m]} ${d}`;
}

export function fmtMonthDay(dateStr: string): string {
  const { m, d } = parseIso(dateStr);
  return `${MONTHS_SHORT[m]} ${d}`;
}

export function fmtShortDay(dateStr: string): string {
  return WEEKDAYS_SHORT[parseIso(dateStr).utcDay];
}

export function fmtFullDay(dateStr: string): string {
  return WEEKDAYS_FULL[parseIso(dateStr).utcDay];
}

export function fmtMonthYear(year: number, month: number): string {
  return `${MONTHS_FULL[month]} ${year}`;
}

export function fmtSignedPts(pts: number): string {
  if (pts > 0) return `+${pts.toLocaleString("en-US")}`;
  if (pts < 0) return `−${Math.abs(pts).toLocaleString("en-US")}`;
  return "0";
}

export function addIsoDays(dateStr: string, delta: number): string {
  const { y, m, d } = parseIso(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d) + delta * 86_400_000);
  const yy = String(dt.getUTCFullYear()).padStart(4, "0");
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function shiftIsoWeek(isoYear: number, isoWeek: number, deltaWeeks: number): string {
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDay = jan4.getUTCDay() || 7;
  const monMs = jan4.getTime() - (jan4IsoDay - 1) * 86_400_000;
  const target = new Date(monMs + (isoWeek - 1 + deltaWeeks) * 7 * 86_400_000);
  const thu = new Date(target.getTime() + 3 * 86_400_000);
  const targetYear = thu.getUTCFullYear();
  const jan1 = new Date(Date.UTC(targetYear, 0, 1));
  const dayOfYear = Math.floor((thu.getTime() - jan1.getTime()) / 86_400_000) + 1;
  const weekNum = Math.ceil(dayOfYear / 7);
  return `${targetYear}-W${String(weekNum).padStart(2, "0")}`;
}

export function shiftMonth(year: number, month: number, deltaMonths: number): string {
  const total = year * 12 + (month - 1) + deltaMonths;
  const newYear = Math.floor(total / 12);
  const newMonth = (((total % 12) + 12) % 12) + 1;
  return `${String(newYear).padStart(4, "0")}-${String(newMonth).padStart(2, "0")}`;
}
