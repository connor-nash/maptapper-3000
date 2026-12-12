import { DatabaseSync } from "node:sqlite";
import {
  addDays,
  daysInMonth,
  getIsoWeek,
  isoWeekDateRange,
  MONTH_DROPS,
  mtToday,
  pad2,
  pad4,
  ROUND_WEIGHTS,
  TeamKey,
} from "./config.js";

export interface PlayerRow {
  id: number;
  discord_id: string;
  username: string;
  created_at: string;
}

export interface ScoreRow {
  id: number;
  player_id: number;
  game_date: string;
  round_scores: string;
  round_emojis: string | null;
  final_score: number;
  is_legacy: number;
  posted_at: string;
}

export interface WeeklyTeamResultRow {
  iso_year: number;
  iso_week: number;
  winner_team: TeamKey | null;
  magma_points: number;
  ocean_points: number;
  tiebreaker_used: number;
  created_at: string;
}

export interface ScoreWithPlayerRow extends ScoreRow {
  discord_id: string;
  username: string;
}

export interface AchievementRow {
  id: number;
  player_id: number;
  achievement_type: string;
  period: string;
  metadata: string | null;
  created_at: string;
}

export interface WeeklyTeamRow {
  iso_year: number;
  iso_week: number;
  player_id: number;
  team_key: TeamKey;
  draft_rank: number | null;
  draft_avg: number;
  joined_midweek: number;
  created_at: string;
  discord_id: string;
  username: string;
}

export interface WeeklyScoreEntry {
  player_id: number;
  discord_id: string;
  username: string;
  weekly_score: number;
  weekly_avg: number;
  best_score: number;
  games_played: number;
}

export interface MonthlyScoreEntry {
  discord_id: string;
  username: string;
  monthly_score: number;
  monthly_avg: number;
  best_score: number;
  games_played: number;
}

export interface AllTimeRow {
  discord_id: string;
  username: string;
  total: number;
  games_played: number;
  avg_score: number;
  best_score: number;
}

export interface AllTimeLowestRow {
  discord_id: string;
  username: string;
  worst_score: number;
  games_played: number;
  avg_score: number;
}

export interface ShotHighlight {
  username: string;
  discord_id: string | null;
  round: number;
  score: number;
  group_avg: number;
  value: number;
}

export interface WhiffHighlight {
  username: string;
  discord_id: string | null;
  round: number;
  score: number;
  cost: number;
}

export interface DailyHighlights {
  group_avg: number;
  player_count: number;
  hardest_round: number;
  hardest_round_avg: number;
  shot: ShotHighlight | null;
  whiff: WhiffHighlight | null;
}

export interface PeriodHighlights {
  group_avg: number;
  total_games: number;
  hardest_day: { game_date: string; avg: number };
  high_game: { username: string; discord_id: string | null; score: number; game_date: string };
  shot: (ShotHighlight & { game_date: string }) | null;
  whiff: (WhiffHighlight & { game_date: string }) | null;
}

let dbPathOverride: string | null = null;
let cachedDb: DatabaseSync | null = null;
let cachedPath: string | null = null;

export function getDbPath(): string {
  return dbPathOverride ?? process.env.DB_PATH ?? "maptap.db";
}

export function setDbPathForTests(path: string | null): void {
  if (cachedDb) {
    cachedDb.close();
    cachedDb = null;
    cachedPath = null;
  }
  dbPathOverride = path;
}

function getDb(): DatabaseSync {
  const path = getDbPath();
  if (!cachedDb || cachedPath !== path) {
    if (cachedDb) cachedDb.close();
    cachedDb = new DatabaseSync(path);
    cachedPath = path;
  }
  return cachedDb;
}

export function initDb(): void {
  const db = getDb();
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;

    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      discord_id TEXT UNIQUE NOT NULL,
      username TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL REFERENCES players(id),
      game_date TEXT NOT NULL,
      round_scores TEXT NOT NULL,
      final_score INTEGER NOT NULL,
      is_legacy INTEGER NOT NULL DEFAULT 0,
      posted_at TEXT DEFAULT (datetime('now')),
      UNIQUE(player_id, game_date)
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL REFERENCES players(id),
      achievement_type TEXT NOT NULL,
      period TEXT NOT NULL,
      metadata TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS summaries_posted (
      summary_type TEXT NOT NULL,
      period TEXT NOT NULL,
      posted_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (summary_type, period)
    );

    CREATE TABLE IF NOT EXISTS bot_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS weekly_teams (
      iso_year INTEGER NOT NULL,
      iso_week INTEGER NOT NULL,
      player_id INTEGER NOT NULL REFERENCES players(id),
      team_key TEXT NOT NULL,
      draft_rank INTEGER,
      draft_avg REAL NOT NULL DEFAULT 0,
      joined_midweek INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (iso_year, iso_week, player_id)
    );

    CREATE TABLE IF NOT EXISTS weekly_team_results (
      iso_year INTEGER NOT NULL,
      iso_week INTEGER NOT NULL,
      winner_team TEXT,
      magma_points INTEGER NOT NULL,
      ocean_points INTEGER NOT NULL,
      tiebreaker_used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (iso_year, iso_week)
    );
  `);

  try {
    db.exec("ALTER TABLE scores ADD COLUMN is_legacy INTEGER NOT NULL DEFAULT 0");
  } catch {
    // Column already exists
  }

  try {
    db.exec("ALTER TABLE scores ADD COLUMN round_emojis TEXT");
  } catch {
    // Column already exists
  }
}

export function parseRoundEmojis(raw: string | null | undefined): (string | null)[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const cleaned = parsed.slice(0, 5).map((e) => {
      const s = typeof e === "string" ? e.trim() : "";
      return s.length > 0 ? s : null;
    });
    return cleaned.some((e) => e !== null) ? cleaned : null;
  } catch {
    return null;
  }
}

function serializeRoundEmojis(roundEmojis?: (string | null)[] | null): string | null {
  if (!roundEmojis) return null;
  const cleaned = roundEmojis.slice(0, 5).map((e) => (e ?? "").trim());
  return cleaned.some((e) => e.length > 0) ? JSON.stringify(cleaned) : null;
}

// --- Player ---

export function upsertPlayer(discordId: string, username: string): number {
  const db = getDb();
  db.prepare(
    "INSERT INTO players (discord_id, username) VALUES (?, ?) " +
      "ON CONFLICT(discord_id) DO UPDATE SET username = excluded.username",
  ).run(discordId, username);
  const row = db
    .prepare("SELECT id FROM players WHERE discord_id = ?")
    .get(discordId) as { id: number };
  return row.id;
}

export function getPlayerByDiscordId(discordId: string): PlayerRow | null {
  const row = getDb()
    .prepare("SELECT * FROM players WHERE discord_id = ?")
    .get(discordId) as PlayerRow | undefined;
  return row ?? null;
}

export function getPlayerById(id: number): PlayerRow | null {
  const row = getDb()
    .prepare("SELECT * FROM players WHERE id = ?")
    .get(id) as PlayerRow | undefined;
  return row ?? null;
}

export function getAllPlayers(): PlayerRow[] {
  return getDb()
    .prepare("SELECT * FROM players ORDER BY username")
    .all() as unknown as PlayerRow[];
}

// --- Scores ---

export function insertScore(
  playerId: number,
  gameDate: string,
  roundScores: number[],
  finalScore: number,
  isLegacy = false,
  roundEmojis?: (string | null)[] | null,
): boolean {
  const serializedEmojis = serializeRoundEmojis(roundEmojis);
  const res = getDb()
    .prepare(
      "INSERT OR IGNORE INTO scores (player_id, game_date, round_scores, round_emojis, final_score, is_legacy) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(
      playerId,
      gameDate,
      JSON.stringify(roundScores),
      serializedEmojis,
      finalScore,
      isLegacy ? 1 : 0,
    );
  return Number(res.changes) > 0;
}

export function updateScoreEmojisIfMissing(
  playerId: number,
  gameDate: string,
  roundEmojis: (string | null)[],
): boolean {
  const serializedEmojis = serializeRoundEmojis(roundEmojis);
  if (!serializedEmojis) return false;
  const res = getDb()
    .prepare(
      "UPDATE scores SET round_emojis = ? WHERE player_id = ? AND game_date = ? AND (round_emojis IS NULL OR round_emojis = '')",
    )
    .run(serializedEmojis, playerId, gameDate);
  return Number(res.changes) > 0;
}

export function getScore(playerId: number, gameDate: string): ScoreRow | null {
  const row = getDb()
    .prepare("SELECT * FROM scores WHERE player_id = ? AND game_date = ?")
    .get(playerId, gameDate) as ScoreRow | undefined;
  return row ?? null;
}

export function getScoresForDate(gameDate: string): ScoreWithPlayerRow[] {
  return getDb()
    .prepare(
      `SELECT s.*, p.discord_id, p.username
       FROM scores s JOIN players p ON s.player_id = p.id
       WHERE s.game_date = ? AND s.is_legacy = 0
       ORDER BY s.final_score DESC`,
    )
    .all(gameDate) as unknown as ScoreWithPlayerRow[];
}

export function getScoresForWeek(isoYear: number, isoWeek: number): ScoreWithPlayerRow[] {
  const [start, end] = isoWeekDateRange(isoYear, isoWeek);
  return getDb()
    .prepare(
      `SELECT s.*, p.discord_id, p.username
       FROM scores s JOIN players p ON s.player_id = p.id
       WHERE s.game_date BETWEEN ? AND ? AND s.is_legacy = 0
       ORDER BY s.game_date, s.final_score DESC`,
    )
    .all(start, end) as unknown as ScoreWithPlayerRow[];
}

export function getScoresForMonth(year: number, month: number): ScoreWithPlayerRow[] {
  const prefix = `${pad4(year)}-${pad2(month)}`;
  return getDb()
    .prepare(
      `SELECT s.*, p.discord_id, p.username
       FROM scores s JOIN players p ON s.player_id = p.id
       WHERE s.game_date LIKE ? AND s.is_legacy = 0
       ORDER BY s.game_date, s.final_score DESC`,
    )
    .all(`${prefix}%`) as unknown as ScoreWithPlayerRow[];
}

export function getPlayerScores(playerId: number, limit = 30): ScoreRow[] {
  return getDb()
    .prepare("SELECT * FROM scores WHERE player_id = ? ORDER BY game_date DESC LIMIT ?")
    .all(playerId, limit) as unknown as ScoreRow[];
}

export function getPlayerAllScores(playerId: number): ScoreRow[] {
  return getDb()
    .prepare("SELECT * FROM scores WHERE player_id = ? AND is_legacy = 0 ORDER BY game_date")
    .all(playerId) as unknown as ScoreRow[];
}

export function getPlayerPreviousScore(
  playerId: number,
  beforeDate: string,
): { final_score: number; game_date: string } | null {
  const row = getDb()
    .prepare(
      "SELECT final_score, game_date FROM scores " +
        "WHERE player_id = ? AND is_legacy = 0 AND game_date < ? " +
        "ORDER BY game_date DESC LIMIT 1",
    )
    .get(playerId, beforeDate) as { final_score: number; game_date: string } | undefined;
  return row ?? null;
}

export function getPlayerCumulativeScore(playerId: number): number {
  const row = getDb()
    .prepare("SELECT COALESCE(SUM(final_score), 0) as total FROM scores WHERE player_id = ? AND is_legacy = 0")
    .get(playerId) as { total: number } | undefined;
  return row?.total ?? 0;
}

export function getPlayerPerfectRoundsCount(playerId: number): number {
  const rows = getDb()
    .prepare("SELECT round_scores FROM scores WHERE player_id = ? AND is_legacy = 0")
    .all(playerId) as { round_scores: string }[];
  let count = 0;
  for (const row of rows) {
    const rounds = JSON.parse(row.round_scores) as number[];
    count += rounds.filter((r) => r === 100).length;
  }
  return count;
}

export function getPlayer69Count(playerId: number): number {
  const rows = getDb()
    .prepare("SELECT round_scores FROM scores WHERE player_id = ? AND is_legacy = 0")
    .all(playerId) as { round_scores: string }[];
  let count = 0;
  for (const row of rows) {
    count += (JSON.parse(row.round_scores) as number[]).filter((r) => r === 69).length;
  }
  return count;
}

export interface SexiestRow {
  player_id: number;
  discord_id: string;
  username: string;
  count: number;
  reached_date: string;
}

export function getSexiestStandings(): SexiestRow[] {
  const rows = getDb()
    .prepare(
      `SELECT s.player_id, s.game_date, s.round_scores, p.discord_id, p.username
       FROM scores s JOIN players p ON p.id = s.player_id
       WHERE s.is_legacy = 0
       ORDER BY s.game_date, s.id`,
    )
    .all() as {
    player_id: number;
    game_date: string;
    round_scores: string;
    discord_id: string;
    username: string;
  }[];
  const byPlayer = new Map<number, SexiestRow>();
  for (const row of rows) {
    const nines = (JSON.parse(row.round_scores) as number[]).filter((r) => r === 69).length;
    if (nines === 0) continue;
    const entry = byPlayer.get(row.player_id);
    if (entry) {
      entry.count += nines;
      entry.reached_date = row.game_date;
    } else {
      byPlayer.set(row.player_id, {
        player_id: row.player_id,
        discord_id: row.discord_id,
        username: row.username,
        count: nines,
        reached_date: row.game_date,
      });
    }
  }
  return [...byPlayer.values()].sort(
    (a, b) =>
      b.count - a.count ||
      a.reached_date.localeCompare(b.reached_date) ||
      a.player_id - b.player_id,
  );
}

export function runFourBangerBackfill(): void {
  if (getConfig("four_banger_backfill_done")) return;
  const rows = getDb()
    .prepare("SELECT player_id, game_date, round_scores FROM scores WHERE is_legacy = 0")
    .all() as { player_id: number; game_date: string; round_scores: string }[];
  for (const row of rows) {
    const hundreds = (JSON.parse(row.round_scores) as number[]).filter((r) => r === 100).length;
    if (hundreds < 4) continue;
    if (!hasAchievement(row.player_id, "four_banger", row.game_date)) {
      recordAchievement(row.player_id, "four_banger", row.game_date, {
        perfect_rounds: hundreds,
      });
    }
    getDb()
      .prepare(
        "DELETE FROM achievements WHERE player_id = ? AND achievement_type = 'turkey' AND period = ?",
      )
      .run(row.player_id, row.game_date);
  }
  setConfig("four_banger_backfill_done", "1");
}

export function getPlayerFumbleCount(playerId: number): number {
  const row = getDb()
    .prepare(
      "SELECT COUNT(*) as cnt FROM achievements WHERE player_id = ? AND achievement_type = 'fumble'",
    )
    .get(playerId) as { cnt: number } | undefined;
  return row?.cnt ?? 0;
}

export function getAllTimeLeaderboard(): AllTimeRow[] {
  return getDb()
    .prepare(
      `SELECT p.discord_id, p.username,
              COALESCE(SUM(s.final_score), 0) as total,
              COUNT(s.id) as games_played,
              COALESCE(AVG(s.final_score), 0) as avg_score,
              COALESCE(MAX(s.final_score), 0) as best_score
       FROM players p
       LEFT JOIN scores s ON s.player_id = p.id
       GROUP BY p.id
       ORDER BY best_score DESC`,
    )
    .all() as unknown as AllTimeRow[];
}

export function getAllTimeLowestLeaderboard(): AllTimeLowestRow[] {
  return getDb()
    .prepare(
      `SELECT p.discord_id, p.username,
              MIN(s.final_score) as worst_score,
              COUNT(s.id) as games_played,
              COALESCE(AVG(s.final_score), 0) as avg_score
       FROM players p
       JOIN scores s ON s.player_id = p.id AND s.is_legacy = 0
       GROUP BY p.id
       ORDER BY worst_score ASC`,
    )
    .all() as unknown as AllTimeLowestRow[];
}

export function getPlayerGameCount(playerId: number): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) as cnt FROM scores WHERE player_id = ? AND is_legacy = 0")
    .get(playerId) as { cnt: number } | undefined;
  return row?.cnt ?? 0;
}

export function getPlayerRollingAvg(playerId: number, days = 30): number | null {
  const cutoff = addDays(mtToday(), -days);
  const row = getDb()
    .prepare(
      "SELECT AVG(final_score) as avg_val FROM scores WHERE player_id = ? AND is_legacy = 0 AND game_date >= ?",
    )
    .get(playerId, cutoff) as { avg_val: number | null } | undefined;
  return row && row.avg_val !== null ? row.avg_val : null;
}

// --- Config ---

export function getConfig(key: string): string | null {
  const row = getDb()
    .prepare("SELECT value FROM bot_config WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setConfig(key: string, value: string): void {
  getDb()
    .prepare(
      "INSERT INTO bot_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .run(key, value);
}

export function deleteConfigKeys(keys: string[]): void {
  if (keys.length === 0) return;
  const placeholders = keys.map(() => "?").join(",");
  getDb()
    .prepare(`DELETE FROM bot_config WHERE key IN (${placeholders})`)
    .run(...keys);
}

export function resetAllData(): void {
  const db = getDb();
  db.exec(`
    DELETE FROM scores;
    DELETE FROM achievements;
    DELETE FROM summaries_posted;
    DELETE FROM weekly_teams;
    DELETE FROM weekly_team_results;
    DELETE FROM players;
  `);
  deleteConfigKeys(["last_top3", "current_bungus_id", "sexiest_player_id"]);
}

// --- Summaries ---

export function markSummaryPosted(summaryType: string, period: string): void {
  getDb()
    .prepare("INSERT OR IGNORE INTO summaries_posted (summary_type, period) VALUES (?, ?)")
    .run(summaryType, period);
}

export function isSummaryPosted(summaryType: string, period: string): boolean {
  const row = getDb()
    .prepare("SELECT 1 as ok FROM summaries_posted WHERE summary_type = ? AND period = ?")
    .get(summaryType, period);
  return row !== undefined;
}

// --- Achievements ---

export function recordAchievement(
  playerId: number,
  achievementType: string,
  period: string,
  metadata?: Record<string, unknown> | null,
): void {
  getDb()
    .prepare(
      "INSERT INTO achievements (player_id, achievement_type, period, metadata) VALUES (?, ?, ?, ?)",
    )
    .run(playerId, achievementType, period, metadata ? JSON.stringify(metadata) : null);
}

export function hasAchievement(playerId: number, achievementType: string, period: string): boolean {
  const row = getDb()
    .prepare(
      "SELECT 1 as ok FROM achievements WHERE player_id = ? AND achievement_type = ? AND period = ?",
    )
    .get(playerId, achievementType, period);
  return row !== undefined;
}

export function getPlayerAchievements(playerId: number): AchievementRow[] {
  return getDb()
    .prepare("SELECT * FROM achievements WHERE player_id = ? ORDER BY created_at DESC")
    .all(playerId) as unknown as AchievementRow[];
}

// --- Highlights & Weekly/Monthly helpers ---

export function rowDiscordId(row: { discord_id?: string | null }): string | null {
  return "discord_id" in row && row.discord_id != null ? String(row.discord_id) : null;
}

export interface HighlightScoreInput {
  username: string;
  discord_id?: string | null;
  round_scores: string;
  round_emojis?: string | null;
  final_score: number;
  game_date?: string;
}

export function computeDailyHighlights(scores: HighlightScoreInput[]): DailyHighlights {
  const players = scores.map((row) => ({
    username: row.username,
    discordId: rowDiscordId(row),
    rounds: JSON.parse(row.round_scores) as number[],
  }));
  const count = players.length;
  const roundAvgs = [0, 1, 2, 3, 4].map(
    (i) => players.reduce((sum, p) => sum + p.rounds[i], 0) / count,
  );
  let hardestIdx = 0;
  for (let i = 1; i < 5; i++) {
    if (roundAvgs[i] < roundAvgs[hardestIdx]) hardestIdx = i;
  }

  let shot: ShotHighlight | null = null;
  if (count >= 2) {
    for (const p of players) {
      for (let i = 0; i < 5; i++) {
        const score = p.rounds[i];
        // Compare against everyone else so a player can't drag the baseline toward themselves.
        const othersAvg = (roundAvgs[i] * count - score) / (count - 1);
        const value = (score - othersAvg) * ROUND_WEIGHTS[i];
        if (value > 0 && (shot === null || value > shot.value)) {
          shot = {
            username: p.username,
            discord_id: p.discordId,
            round: i + 1,
            score,
            group_avg: othersAvg,
            value,
          };
        }
      }
    }
  }

  let whiff: WhiffHighlight | null = null;
  for (const p of players) {
    for (let i = 0; i < 5; i++) {
      const score = p.rounds[i];
      const cost = (100 - score) * ROUND_WEIGHTS[i];
      if (cost > 0 && (whiff === null || cost > whiff.cost)) {
        whiff = {
          username: p.username,
          discord_id: p.discordId,
          round: i + 1,
          score,
          cost,
        };
      }
    }
  }

  return {
    group_avg: scores.reduce((sum, r) => sum + r.final_score, 0) / count,
    player_count: count,
    hardest_round: hardestIdx + 1,
    hardest_round_avg: roundAvgs[hardestIdx],
    shot,
    whiff,
  };
}

export function computePeriodHighlights(
  allScores: (HighlightScoreInput & { game_date: string })[],
): PeriodHighlights | null {
  if (allScores.length === 0) return null;

  const byDate = new Map<string, (HighlightScoreInput & { game_date: string })[]>();
  for (const row of allScores) {
    const list = byDate.get(row.game_date);
    if (list) list.push(row);
    else byDate.set(row.game_date, [row]);
  }

  let hardestDate = "";
  let hardestAvg = Infinity;
  for (const [d, dayRows] of byDate.entries()) {
    const avg = dayRows.reduce((s, r) => s + r.final_score, 0) / dayRows.length;
    if (avg < hardestAvg) {
      hardestAvg = avg;
      hardestDate = d;
    }
  }

  let bestRow = allScores[0];
  for (const r of allScores) {
    if (r.final_score > bestRow.final_score) bestRow = r;
  }

  let bestShot: (ShotHighlight & { game_date: string }) | null = null;
  let worstWhiff: (WhiffHighlight & { game_date: string }) | null = null;
  for (const [d, dayRows] of byDate.entries()) {
    const dayH = computeDailyHighlights(dayRows);
    if (dayH.shot && (bestShot === null || dayH.shot.value > bestShot.value)) {
      bestShot = { ...dayH.shot, game_date: d };
    }
    if (dayH.whiff && (worstWhiff === null || dayH.whiff.cost > worstWhiff.cost)) {
      worstWhiff = { ...dayH.whiff, game_date: d };
    }
  }

  return {
    group_avg: allScores.reduce((s, r) => s + r.final_score, 0) / allScores.length,
    total_games: allScores.length,
    hardest_day: { game_date: hardestDate, avg: hardestAvg },
    high_game: {
      username: bestRow.username,
      discord_id: rowDiscordId(bestRow),
      score: bestRow.final_score,
      game_date: bestRow.game_date,
    },
    shot: bestShot,
    whiff: worstWhiff,
  };
}

export function getWeeklyBungus(
  isoYear: number,
  isoWeek: number,
): { discord_id: string; username: string; worst_score: number; game_date: string } | null {
  const allScores = getScoresForWeek(isoYear, isoWeek);
  if (allScores.length === 0) return null;
  let worst = allScores[0];
  for (const r of allScores) {
    if (r.final_score < worst.final_score) worst = r;
  }
  return {
    discord_id: worst.discord_id,
    username: worst.username,
    worst_score: worst.final_score,
    game_date: worst.game_date,
  };
}

export function computeWeeklyScores(isoYear: number, isoWeek: number): WeeklyScoreEntry[] {
  const allScores = getScoresForWeek(isoYear, isoWeek);
  const byDiscordId = new Map<
    string,
    { player_id: number; discord_id: string; username: string; dailyScores: number[] }
  >();

  for (const row of allScores) {
    let entry = byDiscordId.get(row.discord_id);
    if (!entry) {
      entry = {
        player_id: row.player_id,
        discord_id: row.discord_id,
        username: row.username,
        dailyScores: [],
      };
      byDiscordId.set(row.discord_id, entry);
    }
    entry.dailyScores.push(row.final_score);
  }

  const results: WeeklyScoreEntry[] = [];
  for (const data of byDiscordId.values()) {
    const daily = data.dailyScores;
    const padded = [...daily, ...new Array(Math.max(0, 7 - daily.length)).fill(0)].sort(
      (a, b) => a - b,
    );
    const kept = padded.slice(2);
    const weeklyTotal = kept.reduce((sum, x) => sum + x, 0);
    const weeklyAvg = kept.length > 0 ? weeklyTotal / 5 : 0;
    const best = daily.length > 0 ? Math.max(...daily) : 0;
    results.push({
      player_id: data.player_id,
      discord_id: data.discord_id,
      username: data.username,
      weekly_score: weeklyTotal,
      weekly_avg: weeklyAvg,
      best_score: best,
      games_played: daily.length,
    });
  }

  const existingIds = new Set(results.map((r) => r.discord_id));
  for (const p of getAllPlayers()) {
    if (!existingIds.has(p.discord_id) && !p.discord_id.startsWith("seed:")) {
      results.push({
        player_id: p.id,
        discord_id: p.discord_id,
        username: p.username,
        weekly_score: 0,
        weekly_avg: 0,
        best_score: 0,
        games_played: 0,
      });
    }
  }

  results.sort((a, b) => b.weekly_score - a.weekly_score);
  return results;
}

export function computeMonthlyScores(year: number, month: number): MonthlyScoreEntry[] {
  const allScores = getScoresForMonth(year, month);
  const numDays = daysInMonth(year, month);

  const playerData = new Map<
    string,
    {
      discord_id: string;
      username: string;
      games_played: number;
      best_score: number;
      daily_scores: number[];
    }
  >();

  for (const row of allScores) {
    let entry = playerData.get(row.discord_id);
    if (!entry) {
      entry = {
        discord_id: row.discord_id,
        username: row.username,
        games_played: 0,
        best_score: 0,
        daily_scores: [],
      };
      playerData.set(row.discord_id, entry);
    }
    entry.games_played += 1;
    entry.daily_scores.push(row.final_score);
    if (row.final_score > entry.best_score) entry.best_score = row.final_score;
  }

  const results: MonthlyScoreEntry[] = [];
  const keptCount = numDays - MONTH_DROPS;
  for (const d of playerData.values()) {
    const padded = [
      ...d.daily_scores,
      ...new Array(Math.max(0, numDays - d.daily_scores.length)).fill(0),
    ].sort((a, b) => a - b);
    const kept = padded.slice(MONTH_DROPS);
    const monthlyScore = kept.reduce((sum, x) => sum + x, 0);
    const monthlyAvg = keptCount > 0 ? monthlyScore / keptCount : 0;
    results.push({
      discord_id: d.discord_id,
      username: d.username,
      monthly_score: monthlyScore,
      monthly_avg: monthlyAvg,
      best_score: d.best_score,
      games_played: d.games_played,
    });
  }

  results.sort((a, b) => b.monthly_score - a.monthly_score);
  return results;
}

export function getPlayerMonthGameCount(playerId: number, year: number, month: number): number {
  const prefix = `${pad4(year)}-${pad2(month)}`;
  const row = getDb()
    .prepare(
      "SELECT COUNT(*) as cnt FROM scores WHERE player_id = ? AND game_date LIKE ? AND is_legacy = 0",
    )
    .get(playerId, `${prefix}%`) as { cnt: number } | undefined;
  return row?.cnt ?? 0;
}

export function getPlayerPrevMonthAvg(
  playerId: number,
  year: number,
  month: number,
): number | null {
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prefix = `${pad4(prevYear)}-${pad2(prevMonth)}`;
  const row = getDb()
    .prepare(
      "SELECT AVG(final_score) as avg_val FROM scores WHERE player_id = ? AND game_date LIKE ? AND is_legacy = 0",
    )
    .get(playerId, `${prefix}%`) as { avg_val: number | null } | undefined;
  return row && row.avg_val !== null ? row.avg_val : null;
}

export function getPlayerCurrentMonthAvg(
  playerId: number,
  year: number,
  month: number,
): number | null {
  const prefix = `${pad4(year)}-${pad2(month)}`;
  const row = getDb()
    .prepare(
      "SELECT AVG(final_score) as avg_val FROM scores WHERE player_id = ? AND game_date LIKE ? AND is_legacy = 0",
    )
    .get(playerId, `${prefix}%`) as { avg_val: number | null } | undefined;
  return row && row.avg_val !== null ? row.avg_val : null;
}

export function hasLegacyScores(): boolean {
  const row = getDb().prepare("SELECT 1 as ok FROM scores WHERE is_legacy = 1 LIMIT 1").get();
  return row !== undefined;
}

// --- Seeding / Linking ---

export function seedScore(discordId: string, username: string, finalScore: number): void {
  const playerId = upsertPlayer(discordId, username);
  const gameDate = `2000-01-${pad2((playerId % 28) + 1)}`;
  insertScore(playerId, gameDate, [0, 0, 0, 0, 0], finalScore, true);
}

export function linkPlayer(username: string, realDiscordId: string): boolean {
  const db = getDb();
  const seedRow = db
    .prepare("SELECT id FROM players WHERE username = ? AND discord_id LIKE 'seed:%'")
    .get(username) as { id: number } | undefined;
  if (!seedRow) return false;
  const seededId = seedRow.id;

  const existing = db
    .prepare("SELECT id FROM players WHERE discord_id = ?")
    .get(realDiscordId) as { id: number } | undefined;
  if (existing) {
    db.prepare("UPDATE scores SET player_id = ? WHERE player_id = ?").run(existing.id, seededId);
    db.prepare("UPDATE achievements SET player_id = ? WHERE player_id = ?").run(
      existing.id,
      seededId,
    );
    db.prepare("UPDATE OR IGNORE weekly_teams SET player_id = ? WHERE player_id = ?").run(
      existing.id,
      seededId,
    );
    db.prepare("DELETE FROM weekly_teams WHERE player_id = ?").run(seededId);
    db.prepare("DELETE FROM players WHERE id = ?").run(seededId);
  } else {
    db.prepare("UPDATE players SET discord_id = ? WHERE id = ?").run(realDiscordId, seededId);
  }
  return true;
}

// --- Weekly Teams ---

export function getWeeklyTeams(isoYear: number, isoWeek: number): WeeklyTeamRow[] {
  return getDb()
    .prepare(
      `SELECT wt.*, p.discord_id, p.username
       FROM weekly_teams wt
       JOIN players p ON wt.player_id = p.id
       WHERE wt.iso_year = ? AND wt.iso_week = ?
       ORDER BY wt.team_key, wt.draft_rank IS NULL, wt.draft_rank, p.username`,
    )
    .all(isoYear, isoWeek) as unknown as WeeklyTeamRow[];
}

export function getTeamMapForWeek(isoYear: number, isoWeek: number): Record<string, TeamKey> {
  const map: Record<string, TeamKey> = {};
  for (const row of getWeeklyTeams(isoYear, isoWeek)) {
    map[row.discord_id] = row.team_key;
  }
  return map;
}

export function getTeamMapForDate(gameDate: string): Record<string, TeamKey> {
  const { isoYear, isoWeek } = getIsoWeek(gameDate);
  return getTeamMapForWeek(isoYear, isoWeek);
}

export function saveWeeklyTeamMember(
  isoYear: number,
  isoWeek: number,
  playerId: number,
  teamKey: TeamKey,
  draftRank: number | null,
  draftAvg: number,
  joinedMidweek = false,
): void {
  getDb()
    .prepare(
      `INSERT OR IGNORE INTO weekly_teams
       (iso_year, iso_week, player_id, team_key, draft_rank, draft_avg, joined_midweek)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(isoYear, isoWeek, playerId, teamKey, draftRank, draftAvg, joinedMidweek ? 1 : 0);
}

export function saveWeeklyTeamRoster(
  isoYear: number,
  isoWeek: number,
  entries: {
    player_id: number;
    team_key: TeamKey;
    draft_rank?: number | null;
    draft_avg?: number;
    joined_midweek?: boolean;
  }[],
): void {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO weekly_teams
     (iso_year, iso_week, player_id, team_key, draft_rank, draft_avg, joined_midweek)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  db.exec("BEGIN");
  try {
    for (const e of entries) {
      stmt.run(
        isoYear,
        isoWeek,
        e.player_id,
        e.team_key,
        e.draft_rank ?? null,
        e.draft_avg ?? 0,
        e.joined_midweek ? 1 : 0,
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function saveWeeklyTeamResult(
  isoYear: number,
  isoWeek: number,
  winnerTeam: TeamKey | null,
  magmaPoints: number,
  oceanPoints: number,
  tiebreakerUsed = false,
): void {
  getDb()
    .prepare(
      `INSERT OR IGNORE INTO weekly_team_results
       (iso_year, iso_week, winner_team, magma_points, ocean_points, tiebreaker_used)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(isoYear, isoWeek, winnerTeam, magmaPoints, oceanPoints, tiebreakerUsed ? 1 : 0);
}

export function getWeeklyTeamResult(
  isoYear: number,
  isoWeek: number,
): WeeklyTeamResultRow | null {
  const row = getDb()
    .prepare("SELECT * FROM weekly_team_results WHERE iso_year = ? AND iso_week = ?")
    .get(isoYear, isoWeek) as WeeklyTeamResultRow | undefined;
  return row ?? null;
}

export function getDistinctGameDates(): string[] {
  const rows = getDb()
    .prepare("SELECT DISTINCT game_date FROM scores WHERE is_legacy = 0 ORDER BY game_date DESC")
    .all() as { game_date: string }[];
  return rows.map((r) => r.game_date);
}

export function getDistinctMonths(): { year: number; month: number; period: string }[] {
  const rows = getDb()
    .prepare(
      "SELECT DISTINCT substr(game_date, 1, 7) as period FROM scores WHERE is_legacy = 0 ORDER BY period DESC",
    )
    .all() as { period: string }[];
  return rows
    .filter((r) => /^\d{4}-\d{2}$/.test(r.period))
    .map((r) => {
      const [y, m] = r.period.split("-").map(Number);
      return { year: y, month: m, period: r.period };
    });
}

export function getDistinctWeeks(): { iso_year: number; iso_week: number; period: string }[] {
  const scoreDates = getDistinctGameDates();
  const teamWeeks = getDb()
    .prepare("SELECT DISTINCT iso_year, iso_week FROM weekly_teams")
    .all() as { iso_year: number; iso_week: number }[];

  const seen = new Map<string, { iso_year: number; iso_week: number; period: string }>();
  for (const d of scoreDates) {
    const { isoYear, isoWeek } = getIsoWeek(d);
    const period = `${isoYear}-W${pad2(isoWeek)}`;
    if (!seen.has(period)) seen.set(period, { iso_year: isoYear, iso_week: isoWeek, period });
  }
  for (const tw of teamWeeks) {
    const period = `${tw.iso_year}-W${pad2(tw.iso_week)}`;
    if (!seen.has(period)) seen.set(period, { iso_year: tw.iso_year, iso_week: tw.iso_week, period });
  }
  return [...seen.values()].sort((a, b) => b.period.localeCompare(a.period));
}

export function getPlayerTeamRecord(playerId: number): [number, number, number] {
  const rows = getDb()
    .prepare(
      `SELECT wt.team_key, r.winner_team
       FROM weekly_teams wt
       JOIN weekly_team_results r
         ON wt.iso_year = r.iso_year AND wt.iso_week = r.iso_week
       WHERE wt.player_id = ?`,
    )
    .all(playerId) as { team_key: TeamKey; winner_team: TeamKey | null }[];

  let wins = 0;
  let losses = 0;
  let ties = 0;
  for (const row of rows) {
    if (row.winner_team === null) ties += 1;
    else if (row.winner_team === row.team_key) wins += 1;
    else losses += 1;
  }
  return [wins, losses, ties];
}
