export const TIMEZONE = "America/Denver";
export const SUMMARY_HOUR = 7;
export const SUMMARY_MINUTE = 0;

export const EMBED_COLOR = 0x2ecc71;
export const MAPTAP_URL = "https://www.maptap.gg";

export const ROUND_WEIGHTS = [1, 1, 2, 3, 3] as const;
export const ROUND_MAX_WEIGHTED = ROUND_WEIGHTS.reduce((acc, w) => acc + w * 100, 0);

export const FUMBLE_PROJECTED_THRESHOLD = 960;

export const SCORE_MILESTONES = [100_000, 250_000, 500_000, 1_000_000] as const;
export const PERFECT_ROUND_MILESTONES = [100, 200, 300, 500] as const;

export const WEEK_DAYS = 7;
export const WEEK_DROPS = 2;
export const MONTH_DROPS = 8;

export const HANDICAP_WINDOW_DAYS = 30;
export const MIN_HANDICAP_GAMES = 5;

export type TeamKey = "magma" | "ocean";

export const TEAMS: Record<
  TeamKey,
  { name: string; short: string; emoji: string; color: number; roleName: string }
> = {
  magma: {
    name: "Team Magma",
    short: "Magma",
    emoji: "🌋",
    color: 0xe74c3c,
    roleName: "🌋 Team Magma",
  },
  ocean: {
    name: "Team Ocean",
    short: "Ocean",
    emoji: "🌊",
    color: 0x3498db,
    roleName: "🌊 Team Ocean",
  },
};

export const TEAM_DAILY_WEIGHTS = {
  dailyAvgWin: 500,
  dailyTop3: [400, 200, 100],
  perfectRound: 100,
  score950: 200,
  score1000: 500,
  dailyBungus: -150,
  fumble: -200,
};

export const TEAM_WEEKLY_WEIGHTS = {
  teamAvg: 2500,
  highGame: 1500,
  clutchR5: 1000,
  weeklyBungus: -500,
  lostBud: -300,
};

export const SEXIEST_EMOJI = "😏";

export const MAXG_DISCORD_ID = "1560362751275171884";
export const CHEAT_ALERT_THRESHOLD = 930;

export const TEAM_BATTLE_LAUNCH_STR = "2026-11-30T07:00";

export interface MtDateTime {
  dateStr: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

const MS_PER_DAY = 86_400_000;

const mtFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
}

export function parseIsoDate(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split("-").map(Number);
  return { year: y, month: m, day: d };
}

export function weekdayIndex(dateStr: string): number {
  const { year, month, day } = parseIsoDate(dateStr);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (utcDay + 6) % 7;
}

export function toMtDateTime(instant: Date): MtDateTime {
  const parts = mtFormatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = get("hour") % 24;
  const minute = get("minute");
  const second = get("second");
  const dateStr = formatIsoDate(year, month, day);
  return {
    dateStr,
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday: weekdayIndex(dateStr),
  };
}

export function makeMtDateTime(
  dateStr: string,
  hour = 0,
  minute = 0,
  second = 0,
): MtDateTime {
  const { year, month, day } = parseIsoDate(dateStr);
  return {
    dateStr,
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday: weekdayIndex(dateStr),
  };
}

let clockOverride: (() => MtDateTime) | null = null;

export function setClockForTests(fn: (() => MtDateTime) | null): void {
  clockOverride = fn;
}

export function mtNow(): MtDateTime {
  return clockOverride ? clockOverride() : toMtDateTime(new Date());
}

export function mtToday(): string {
  return mtNow().dateStr;
}

export function addDays(dateStr: string, deltaDays: number): string {
  const { year, month, day } = parseIsoDate(dateStr);
  const d = new Date(Date.UTC(year, month - 1, day) + deltaDays * MS_PER_DAY);
  return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getIsoWeek(dateStr: string): { isoYear: number; isoWeek: number } {
  const { year, month, day } = parseIsoDate(dateStr);
  const d = new Date(Date.UTC(year, month - 1, day));
  const isoDay = d.getUTCDay() || 7;
  const thu = new Date(d.getTime() + (4 - isoDay) * MS_PER_DAY);
  const isoYear = thu.getUTCFullYear();
  const jan1 = new Date(Date.UTC(isoYear, 0, 1));
  const dayOfYear = Math.floor((thu.getTime() - jan1.getTime()) / MS_PER_DAY) + 1;
  return { isoYear, isoWeek: Math.ceil(dayOfYear / 7) };
}

export function isoWeekDateRange(isoYear: number, isoWeek: number): [string, string] {
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDay = jan4.getUTCDay() || 7;
  const week1MonMs = jan4.getTime() - (jan4IsoDay - 1) * MS_PER_DAY;
  const start = new Date(week1MonMs + (isoWeek - 1) * 7 * MS_PER_DAY);
  const end = new Date(start.getTime() + 6 * MS_PER_DAY);
  return [
    formatIsoDate(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate()),
    formatIsoDate(end.getUTCFullYear(), end.getUTCMonth() + 1, end.getUTCDate()),
  ];
}
