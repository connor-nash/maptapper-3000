import { addDays, HANDICAP_WINDOW_DAYS } from "./config.js";
import * as db from "./database.js";
import type { PlayerStats } from "./embeds.js";

export function currentStreak(playedDates: Set<string>, todayStr: string): number {
  // Today's game may not be played yet, so a streak ending yesterday is still alive.
  let day = playedDates.has(todayStr) ? todayStr : addDays(todayStr, -1);
  let streak = 0;
  while (playedDates.has(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

export function buildPlayerStats(playerId: number, todayStr: string): PlayerStats {
  const allScores = db.getPlayerAllScores(playerId);
  const [teamWins, teamLosses, teamTies] = db.getPlayerTeamRecord(playerId);

  if (allScores.length === 0) {
    return {
      games_played: 0,
      total_score: 0,
      best_score: null,
      avg_score: 0,
      rolling_avg: 0,
      streak: 0,
      turkeys: 0,
      perfect_scores: 0,
      perfect_rounds: 0,
      fumbles: 0,
      nice_count: 0,
      team_wins: teamWins,
      team_losses: teamLosses,
      team_ties: teamTies,
    };
  }

  const finalScores = allScores.map((r) => r.final_score);
  const gamesPlayed = allScores.length;
  const totalScore = finalScores.reduce((a, b) => a + b, 0);
  const bestScore = Math.max(...finalScores);
  const avgScore = totalScore / gamesPlayed;
  const rollingAvg = db.getPlayerRollingAvg(playerId, HANDICAP_WINDOW_DAYS) ?? 0;

  const playedDates = new Set(allScores.map((r) => r.game_date));
  const streak = currentStreak(playedDates, todayStr);

  const achRows = db.getPlayerAchievements(playerId);
  const turkeys = achRows.filter((a) => a.achievement_type === "turkey").length;
  const perfectScores = achRows.filter((a) => a.achievement_type === "perfect_score").length;

  return {
    games_played: gamesPlayed,
    total_score: totalScore,
    best_score: bestScore,
    avg_score: avgScore,
    rolling_avg: rollingAvg,
    streak,
    turkeys,
    perfect_scores: perfectScores,
    perfect_rounds: db.getPlayerPerfectRoundsCount(playerId),
    fumbles: db.getPlayerFumbleCount(playerId),
    nice_count: db.getPlayer69Count(playerId),
    team_wins: teamWins,
    team_losses: teamLosses,
    team_ties: teamTies,
  };
}
