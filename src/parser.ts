import { formatIsoDate, mtToday, parseIsoDate, ROUND_WEIGHTS } from "./config.js";

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const PATTERN =
  /(?:<?https?:\/\/)?(?:www\.)?\bmaptap\.gg>?\s+(\w+)\s+(\d{1,2})\s*[\r\n]+\s*([^\d\s\r\n]*)(\d{1,3})(\S*)\s+([^\d\s\r\n]*)(\d{1,3})(\S*)\s+([^\d\s\r\n]*)(\d{1,3})(\S*)\s+([^\d\s\r\n]*)(\d{1,3})(\S*)\s+([^\d\s\r\n]*)(\d{1,3})(\S*)\s*[\r\n]+\s*Final score:\s*(\d+)/i;

export interface ParsedScore {
  gameDate: string;
  roundScores: number[];
  roundEmojis: string[];
  finalScore: number;
}

function closestDate(month: number, day: number, todayStr: string): string | null {
  // The share text has no year, so a Dec 31 game pasted on Jan 1 must resolve to last year.
  const { year: todayYear, month: todayMonth, day: todayDay } = parseIsoDate(todayStr);
  const todayMs = Date.UTC(todayYear, todayMonth - 1, todayDay);
  const candidates: { dateStr: string; diff: number }[] = [];

  for (const year of [todayYear - 1, todayYear, todayYear + 1]) {
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() === year && dt.getUTCMonth() + 1 === month && dt.getUTCDate() === day) {
      candidates.push({
        dateStr: formatIsoDate(year, month, day),
        diff: Math.abs(dt.getTime() - todayMs),
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.diff - b.diff);
  return candidates[0].dateStr;
}

export function parseMaptapShare(text: string): ParsedScore | null {
  const m = PATTERN.exec(text);
  if (!m) return null;

  const month = MONTHS[m[1].toLowerCase()];
  if (!month) return null;

  const day = Number(m[2]);
  const roundScores = [m[4], m[7], m[10], m[13], m[16]].map(Number);
  const roundEmojis = [
    `${m[3]}${m[5]}`,
    `${m[6]}${m[8]}`,
    `${m[9]}${m[11]}`,
    `${m[12]}${m[14]}`,
    `${m[15]}${m[17]}`,
  ].map((e) => e.trim());
  const finalScore = Number(m[18]);

  if (!roundScores.every((r) => r >= 0 && r <= 100)) return null;

  const weighted = roundScores.reduce((sum, r, i) => sum + r * ROUND_WEIGHTS[i], 0);
  if (weighted !== finalScore) return null;

  const gameDate = closestDate(month, day, mtToday());
  if (gameDate === null) return null;

  return { gameDate, roundScores, roundEmojis, finalScore };
}

export function looksLikeMaptap(text: string): boolean {
  return text.toLowerCase().includes("maptap.gg");
}
