import {
  daysInMonth,
  FUMBLE_PROJECTED_THRESHOLD,
  pad2,
  pad4,
  PERFECT_ROUND_MILESTONES,
  ROUND_WEIGHTS,
  SCORE_MILESTONES,
} from "./config.js";
import * as db from "./database.js";

export interface ImmediateAchievement {
  type: string;
  metadata: Record<string, unknown>;
}

export interface PeriodAchievement {
  type: string;
  player_id?: number;
  username?: string;
  discord_id?: string;
  players?: string[];
  metadata: Record<string, unknown>;
}

export function projectedScoreWithoutWorst(roundScores: number[]): [number, number] {
  let worstIdx = 0;
  for (let i = 1; i < roundScores.length; i++) {
    if (roundScores[i] < roundScores[worstIdx]) worstIdx = i;
  }
  const othersSum = roundScores.reduce((acc, r, i) => (i === worstIdx ? acc : acc + r), 0);
  const avgOthers = othersSum / 4;

  let projected = 0;
  for (let i = 0; i < 5; i++) {
    projected += (i === worstIdx ? avgOthers : roundScores[i]) * ROUND_WEIGHTS[i];
  }
  return [Math.trunc(projected), worstIdx];
}

export function isFumble(
  roundScores: number[],
): [boolean, { projected: number; worst_round: number; worst_score: number }] {
  const [projected, worstIdx] = projectedScoreWithoutWorst(roundScores);
  const worstRoundScore = roundScores[worstIdx];
  const avgOthers = (roundScores.reduce((a, b) => a + b, 0) - worstRoundScore) / 4;
  const triggered =
    projected >= FUMBLE_PROJECTED_THRESHOLD && avgOthers - worstRoundScore >= 40;
  return [
    triggered,
    {
      projected,
      worst_round: worstIdx + 1,
      worst_score: worstRoundScore,
    },
  ];
}

export function checkImmediateAchievements(
  playerId: number,
  roundScores: number[],
  finalScore: number,
  gameDate: string,
): ImmediateAchievement[] {
  const results: ImmediateAchievement[] = [];

  if (finalScore === 1000 && !db.hasAchievement(playerId, "perfect_score", gameDate)) {
    db.recordAchievement(playerId, "perfect_score", gameDate);
    results.push({ type: "perfect_score", metadata: {} });
  }

  const perfectCount = roundScores.filter((r) => r === 100).length;
  if (perfectCount >= 4) {
    if (!db.hasAchievement(playerId, "four_banger", gameDate)) {
      const meta = { perfect_rounds: perfectCount };
      db.recordAchievement(playerId, "four_banger", gameDate, meta);
      results.push({ type: "four_banger", metadata: meta });
    }
  } else if (perfectCount === 3 && !db.hasAchievement(playerId, "turkey", gameDate)) {
    const meta = { perfect_rounds: perfectCount };
    db.recordAchievement(playerId, "turkey", gameDate, meta);
    results.push({ type: "turkey", metadata: meta });
  }

  const cumulative = db.getPlayerCumulativeScore(playerId);
  const prevCumulative = cumulative - finalScore;
  for (const milestone of SCORE_MILESTONES) {
    if (prevCumulative < milestone && milestone <= cumulative) {
      const key = `score_milestone_${milestone}`;
      if (!db.hasAchievement(playerId, key, gameDate)) {
        db.recordAchievement(playerId, key, gameDate, { milestone });
        results.push({ type: "score_milestone", metadata: { milestone, total: cumulative } });
      }
    }
  }

  const sixtyNineRounds = roundScores
    .map((r, i) => (r === 69 ? i + 1 : null))
    .filter((x): x is number => x !== null);
  if (sixtyNineRounds.length > 0 && !db.hasAchievement(playerId, "sixty_nine", gameDate)) {
    const meta = { rounds: sixtyNineRounds };
    db.recordAchievement(playerId, "sixty_nine", gameDate, meta);
    results.push({ type: "sixty_nine", metadata: meta });
  }

  const totalPerfect = db.getPlayerPerfectRoundsCount(playerId);
  const prevPerfect = totalPerfect - perfectCount;
  for (const milestone of PERFECT_ROUND_MILESTONES) {
    if (prevPerfect < milestone && milestone <= totalPerfect) {
      const key = `perfect_round_milestone_${milestone}`;
      if (!db.hasAchievement(playerId, key, gameDate)) {
        db.recordAchievement(playerId, key, gameDate, { milestone });
        results.push({
          type: "perfect_round_milestone",
          metadata: { milestone, total: totalPerfect },
        });
      }
    }
  }

  const [fumbled, fumbleMeta] = isFumble(roundScores);
  if (fumbled && !db.hasAchievement(playerId, "fumble", gameDate)) {
    const meta = { ...fumbleMeta, actual: finalScore };
    db.recordAchievement(playerId, "fumble", gameDate, meta);
    results.push({ type: "fumble", metadata: meta });
  }

  const prev = db.getPlayerPreviousScore(playerId, gameDate);
  if (prev && finalScore === prev.final_score && !db.hasAchievement(playerId, "deja_vu", gameDate)) {
    const meta = { score: finalScore };
    db.recordAchievement(playerId, "deja_vu", gameDate, meta);
    results.push({ type: "deja_vu", metadata: meta });
  }

  return results;
}

export interface SexiestCrown {
  holder: db.SexiestRow;
  previousDiscordId: string | null;
  standings: db.SexiestRow[];
}

export function checkSexiestCrown(announceFirst: boolean): SexiestCrown | null {
  const standings = db.getSexiestStandings();
  const holder = standings[0];
  if (!holder) return null;
  const stored = db.getConfig("sexiest_player_id");
  if (stored === holder.discord_id) return null;
  if (!stored && !announceFirst) return null;
  db.setConfig("sexiest_player_id", holder.discord_id);
  return { holder, previousDiscordId: stored, standings };
}

export function checkDailyAchievements(gameDate: string): PeriodAchievement[] {
  const results: PeriodAchievement[] = [];
  const scores = db.getScoresForDate(gameDate);
  if (scores.length === 0) return results;

  const scoreMap = new Map<number, db.ScoreWithPlayerRow[]>();
  for (const row of scores) {
    const list = scoreMap.get(row.final_score);
    if (list) list.push(row);
    else scoreMap.set(row.final_score, [row]);
  }

  for (const [finalScore, rows] of scoreMap.entries()) {
    if (rows.length >= 2) {
      const names = rows.map((r) => r.username);
      for (const row of rows) {
        if (!db.hasAchievement(row.player_id, "twinsies", gameDate)) {
          const others = rows
            .filter((r) => r.player_id !== row.player_id)
            .map((r) => r.username);
          db.recordAchievement(row.player_id, "twinsies", gameDate, {
            score: finalScore,
            shared_with: others,
          });
        }
      }
      results.push({
        type: "twinsies",
        players: names,
        metadata: { score: finalScore, count: rows.length },
      });
    }
  }

  return results;
}

export function checkWeeklyAchievements(isoYear: number, isoWeek: number): PeriodAchievement[] {
  const results: PeriodAchievement[] = [];
  const scores = db.getScoresForWeek(isoYear, isoWeek);
  if (scores.length === 0) return results;

  const period = `${isoYear}-W${pad2(isoWeek)}`;
  let worstScore = 101;
  let worstRow: db.ScoreWithPlayerRow | null = null;
  let worstRoundIdx = 0;

  for (const row of scores) {
    const rounds = JSON.parse(row.round_scores) as number[];
    for (let i = 0; i < rounds.length; i++) {
      if (rounds[i] < worstScore) {
        worstScore = rounds[i];
        worstRow = row;
        worstRoundIdx = i + 1;
      }
    }
  }

  if (worstRow !== null && !db.hasAchievement(worstRow.player_id, "lost_bud", period)) {
    const meta = {
      score: worstScore,
      round: worstRoundIdx,
      date: worstRow.game_date,
    };
    db.recordAchievement(worstRow.player_id, "lost_bud", period, meta);
    results.push({
      type: "lost_bud",
      player_id: worstRow.player_id,
      username: worstRow.username,
      discord_id: worstRow.discord_id,
      metadata: meta,
    });
  }

  return results;
}

export function checkMonthlyAchievements(year: number, month: number): PeriodAchievement[] {
  const results: PeriodAchievement[] = [];
  const period = `${pad4(year)}-${pad2(month)}`;
  const numDays = daysInMonth(year, month);
  const allPlayers = db.getAllPlayers();
  if (allPlayers.length === 0) return results;

  const playerGameCounts = allPlayers.map((p) => ({
    player_id: p.id,
    discord_id: p.discord_id,
    username: p.username,
    games_played: db.getPlayerMonthGameCount(p.id, year, month),
  }));

  const perfectPlayers = playerGameCounts.filter((p) => p.games_played === numDays);
  for (const p of perfectPlayers) {
    if (!db.hasAchievement(p.player_id, "get_a_life", period)) {
      db.recordAchievement(p.player_id, "get_a_life", period, { days: numDays });
    }
    results.push({
      type: "get_a_life",
      player_id: p.player_id,
      username: p.username,
      discord_id: p.discord_id,
      metadata: { days: numDays },
    });
  }

  // Exclude perfect-attendance players so a 1-player or all-perfect month never triggers MIA for them.
  const activeNonPerfect = playerGameCounts.filter(
    (p) => p.games_played > 0 && p.games_played < numDays,
  );
  if (activeNonPerfect.length > 0) {
    const minGames = Math.min(...activeNonPerfect.map((p) => p.games_played));
    const miaPlayers = activeNonPerfect.filter((p) => p.games_played === minGames);
    for (const p of miaPlayers) {
      if (!db.hasAchievement(p.player_id, "mia", period)) {
        db.recordAchievement(p.player_id, "mia", period, { games_played: minGames });
      }
      results.push({
        type: "mia",
        player_id: p.player_id,
        username: p.username,
        discord_id: p.discord_id,
        metadata: { games_played: minGames, days_in_month: numDays },
      });
    }
  }

  const improvements: {
    player_id: number;
    discord_id: string;
    username: string;
    improvement: number;
    curr_avg: number;
    prev_avg: number;
  }[] = [];

  for (const player of allPlayers) {
    const currAvg = db.getPlayerCurrentMonthAvg(player.id, year, month);
    const prevAvg = db.getPlayerPrevMonthAvg(player.id, year, month);
    if (currAvg !== null && prevAvg !== null) {
      improvements.push({
        player_id: player.id,
        discord_id: player.discord_id,
        username: player.username,
        improvement: currAvg - prevAvg,
        curr_avg: currAvg,
        prev_avg: prevAvg,
      });
    }
  }

  if (improvements.length > 0) {
    let best = improvements[0];
    for (const imp of improvements) {
      if (imp.improvement > best.improvement) best = imp;
    }
    if (best.improvement > 0) {
      if (!db.hasAchievement(best.player_id, "most_improved", period)) {
        db.recordAchievement(best.player_id, "most_improved", period, {
          improvement: best.improvement,
          curr_avg: best.curr_avg,
          prev_avg: best.prev_avg,
        });
      }
      results.push({
        type: "most_improved",
        player_id: best.player_id,
        username: best.username,
        discord_id: best.discord_id,
        metadata: best,
      });
    }
  }

  return results;
}
