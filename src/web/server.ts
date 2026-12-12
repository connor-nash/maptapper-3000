import fs from "node:fs";
import http, { IncomingMessage, Server, ServerResponse } from "node:http";
import path from "node:path";
import { URL } from "node:url";
import {
  addDays,
  daysInMonth,
  getIsoWeek,
  HANDICAP_WINDOW_DAYS,
  isoWeekDateRange,
  MIN_HANDICAP_GAMES,
  MONTH_DROPS,
  mtToday,
  pad2,
  pad4,
  TEAM_DAILY_WEIGHTS,
  TEAM_WEEKLY_WEIGHTS,
  TeamKey,
  TEAMS,
  WEEK_DROPS,
} from "../config.js";
import * as db from "../database.js";
import { buildPlayerStats } from "../streak.js";
import * as teams from "../teams.js";
import { verifyWebAccessKey } from "./links.js";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

function sendJson(res: ServerResponse, statusCode: number, data: unknown, headOnly = false): void {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(headOnly ? undefined : body);
}

function sendFile(
  res: ServerResponse,
  filePath: string,
  cacheControl: string,
  headOnly = false,
): void {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
  const content = fs.readFileSync(filePath);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    "Content-Length": content.length,
  });
  res.end(headOnly ? undefined : content);
}

function parseIsoWeekParam(raw: string | null): { isoYear: number; isoWeek: number } | null {
  if (!raw) return null;
  const m = /^(\d{4})-W(\d{1,2})$/i.exec(raw.trim());
  if (!m) return null;
  const isoYear = Number(m[1]);
  const isoWeek = Number(m[2]);
  if (isoWeek < 1 || isoWeek > 53) return null;
  return { isoYear, isoWeek };
}

function parseMonthParam(raw: string | null): { year: number; month: number } | null {
  if (!raw) return null;
  const m = /^(\d{4})-(\d{1,2})$/.exec(raw.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

function isIsoDateParam(raw: string | null): raw is string {
  return Boolean(raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()));
}

function buildMetaPayload() {
  const today = mtToday();
  const currWeek = getIsoWeek(today);
  const [startDate, endDate] = isoWeekDateRange(currWeek.isoYear, currWeek.isoWeek);
  const currPeriod = `${currWeek.isoYear}-W${pad2(currWeek.isoWeek)}`;
  const [yStr, mStr] = today.split("-");
  const currYear = Number(yStr);
  const currMonth = Number(mStr);

  const availableDates = db.getDistinctGameDates();
  const availableWeeks = db.getDistinctWeeks().map((w) => {
    const [s, e] = isoWeekDateRange(w.iso_year, w.iso_week);
    return {
      isoYear: w.iso_year,
      isoWeek: w.iso_week,
      period: w.period,
      startDate: s,
      endDate: e,
      hasTeams: db.getWeeklyTeams(w.iso_year, w.iso_week).length > 0,
    };
  });
  const availableMonths = db.getDistinctMonths();
  const teamBattleActive = teams.isTeamBattleActive();
  const latestTeamWeek =
    availableWeeks.find((w) => w.hasTeams)?.period ?? (teamBattleActive ? currPeriod : null);

  return {
    today,
    latestDate: availableDates[0] ?? today,
    currentWeek: {
      isoYear: currWeek.isoYear,
      isoWeek: currWeek.isoWeek,
      period: currPeriod,
      startDate,
      endDate,
    },
    currentMonth: {
      year: currYear,
      month: currMonth,
      period: `${pad4(currYear)}-${pad2(currMonth)}`,
    },
    teamBattleActive,
    latestTeamWeek,
    currentBungusId: db.getConfig("current_bungus_id"),
    sexiestDiscordId: db.getConfig("sexiest_player_id"),
    availableDates,
    availableWeeks,
    availableMonths,
  };
}

function buildDailyPayload(dateParam: string | null) {
  const today = mtToday();
  const availableDates = db.getDistinctGameDates();
  const defaultDate =
    db.getScoresForDate(today).length > 0 ? today : (availableDates[0] ?? today);
  const gameDate = isIsoDateParam(dateParam) ? dateParam.trim() : defaultDate;

  const rawScores = db.getScoresForDate(gameDate);
  const teamMap = teams.isTeamBattleActive() ? db.getTeamMapForDate(gameDate) : {};

  let prevScore: number | null = null;
  let prevRank = 0;
  const scores = rawScores.map((row, idx) => {
    const rank = prevScore !== null && row.final_score === prevScore ? prevRank : idx + 1;
    prevScore = row.final_score;
    prevRank = rank;
    return {
      rank,
      playerId: row.player_id,
      discordId: row.discord_id,
      username: row.username,
      team: teamMap[row.discord_id] ?? null,
      finalScore: row.final_score,
      rounds: JSON.parse(row.round_scores) as number[],
      roundEmojis: db.parseRoundEmojis(row.round_emojis),
    };
  });

  const roundAverages =
    scores.length > 0
      ? [0, 1, 2, 3, 4].map(
          (i) => scores.reduce((sum, s) => sum + s.rounds[i], 0) / scores.length,
        )
      : null;

  const highlights = rawScores.length > 0 ? db.computeDailyHighlights(rawScores) : null;

  const scoreGroups = new Map<number, typeof scores>();
  for (const s of scores) {
    const list = scoreGroups.get(s.finalScore);
    if (list) list.push(s);
    else scoreGroups.set(s.finalScore, [s]);
  }
  const twinsies = [...scoreGroups.entries()]
    .filter(([, group]) => group.length >= 2)
    .map(([score, group]) => ({
      score,
      players: group.map((g) => ({
        discordId: g.discordId,
        username: g.username,
        team: g.team,
      })),
    }));

  return {
    gameDate,
    isToday: gameDate === today,
    scores,
    roundAverages,
    highlights,
    twinsies,
  };
}

function buildWeeklyPayload(weekParam: string | null) {
  const today = mtToday();
  const currWeek = getIsoWeek(today);
  const currPeriod = `${currWeek.isoYear}-W${pad2(currWeek.isoWeek)}`;
  const distinctWeeks = db.getDistinctWeeks();

  const parsed = parseIsoWeekParam(weekParam);
  let isoYear: number;
  let isoWeek: number;
  if (parsed) {
    isoYear = parsed.isoYear;
    isoWeek = parsed.isoWeek;
  } else if (db.getScoresForWeek(currWeek.isoYear, currWeek.isoWeek).length > 0) {
    isoYear = currWeek.isoYear;
    isoWeek = currWeek.isoWeek;
  } else if (distinctWeeks.length > 0) {
    isoYear = distinctWeeks[0].iso_year;
    isoWeek = distinctWeeks[0].iso_week;
  } else {
    isoYear = currWeek.isoYear;
    isoWeek = currWeek.isoWeek;
  }

  const period = `${isoYear}-W${pad2(isoWeek)}`;
  const [startDate, endDate] = isoWeekDateRange(isoYear, isoWeek);
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(startDate, i));

  const rawScores = db.getScoresForWeek(isoYear, isoWeek);
  const teamMap = teams.isTeamBattleActive() ? db.getTeamMapForWeek(isoYear, isoWeek) : {};

  const scoreByPlayerDate = new Map<string, db.ScoreWithPlayerRow>();
  for (const row of rawScores) {
    scoreByPlayerDate.set(`${row.discord_id}:${row.game_date}`, row);
  }

  const active = db
    .computeWeeklyScores(isoYear, isoWeek)
    .filter((entry) => entry.games_played > 0)
    .sort((a, b) => {
      if (b.weekly_avg !== a.weekly_avg) return b.weekly_avg - a.weekly_avg;
      if (b.best_score !== a.best_score) return b.best_score - a.best_score;
      return a.username.localeCompare(b.username);
    });

  const standings = active.map((entry, idx) => {
    const rawSlots = weekDates.map((d) => {
      const row = scoreByPlayerDate.get(`${entry.discord_id}:${d}`);
      return {
        gameDate: d,
        score: row ? row.final_score : null,
        rounds: row ? (JSON.parse(row.round_scores) as number[]) : null,
        roundEmojis: row ? db.parseRoundEmojis(row.round_emojis) : null,
      };
    });
    const dropIndices = new Set(
      rawSlots
        .map((s, i) => ({ val: s.score ?? -1, i }))
        .sort((a, b) => a.val - b.val)
        .slice(0, WEEK_DROPS)
        .map((x) => x.i),
    );
    const days = rawSlots.map((s, i) => ({ ...s, dropped: dropIndices.has(i) }));

    return {
      rank: idx + 1,
      playerId: entry.player_id,
      discordId: entry.discord_id,
      username: entry.username,
      team: teamMap[entry.discord_id] ?? null,
      weeklyScore: entry.weekly_score,
      weeklyAvg: entry.weekly_avg,
      bestScore: entry.best_score,
      gamesPlayed: entry.games_played,
      days,
    };
  });

  const highlights = db.computePeriodHighlights(rawScores);
  const bungusRaw = db.getWeeklyBungus(isoYear, isoWeek);
  const bungus = bungusRaw
    ? {
        ...bungusRaw,
        team: teamMap[bungusRaw.discord_id] ?? null,
      }
    : null;

  let lostBud: {
    discordId: string;
    username: string;
    team: TeamKey | null;
    score: number;
    round: number;
    gameDate: string;
  } | null = null;
  if (rawScores.length > 0) {
    let worstScore = 101;
    let worstRow: db.ScoreWithPlayerRow | null = null;
    let worstRound = 1;
    for (const row of rawScores) {
      const rounds = JSON.parse(row.round_scores) as number[];
      for (let i = 0; i < rounds.length; i++) {
        if (rounds[i] < worstScore) {
          worstScore = rounds[i];
          worstRow = row;
          worstRound = i + 1;
        }
      }
    }
    if (worstRow) {
      lostBud = {
        discordId: worstRow.discord_id,
        username: worstRow.username,
        team: teamMap[worstRow.discord_id] ?? null,
        score: worstScore,
        round: worstRound,
        gameDate: worstRow.game_date,
      };
    }
  }

  return {
    isoYear,
    isoWeek,
    period,
    startDate,
    endDate,
    isCurrentWeek: period === currPeriod,
    drops: WEEK_DROPS,
    standings,
    highlights,
    bungus,
    lostBud,
  };
}

function buildMonthlyPayload(monthParam: string | null) {
  const today = mtToday();
  const [yStr, mStr] = today.split("-");
  const currYear = Number(yStr);
  const currMonth = Number(mStr);
  const currPeriod = `${pad4(currYear)}-${pad2(currMonth)}`;
  const distinctMonths = db.getDistinctMonths();

  const parsed = parseMonthParam(monthParam);
  let year: number;
  let month: number;
  if (parsed) {
    year = parsed.year;
    month = parsed.month;
  } else if (db.getScoresForMonth(currYear, currMonth).length > 0) {
    year = currYear;
    month = currMonth;
  } else if (distinctMonths.length > 0) {
    year = distinctMonths[0].year;
    month = distinctMonths[0].month;
  } else {
    year = currYear;
    month = currMonth;
  }

  const period = `${pad4(year)}-${pad2(month)}`;
  const numDays = daysInMonth(year, month);
  const monthScores = db.getScoresForMonth(year, month);
  const monthlyData = [...db.computeMonthlyScores(year, month)].sort((a, b) => {
    if (b.monthly_avg !== a.monthly_avg) return b.monthly_avg - a.monthly_avg;
    if (b.best_score !== a.best_score) return b.best_score - a.best_score;
    return a.username.localeCompare(b.username);
  });

  const standings = monthlyData.map((d, idx) => ({
    rank: idx + 1,
    discordId: d.discord_id,
    username: d.username,
    monthlyScore: d.monthly_score,
    monthlyAvg: d.monthly_avg,
    bestScore: d.best_score,
    gamesPlayed: d.games_played,
  }));

  const highlights = db.computePeriodHighlights(monthScores);

  // Read-only award previews (never write achievement rows during GET requests).
  const allPlayers = db.getAllPlayers();
  const counts = allPlayers.map((p) => ({
    discordId: p.discord_id,
    username: p.username,
    gamesPlayed: db.getPlayerMonthGameCount(p.id, year, month),
    playerId: p.id,
  }));
  const getALife = counts.filter((p) => p.gamesPlayed === numDays).map((p) => ({
    discordId: p.discordId,
    username: p.username,
    days: numDays,
  }));

  const activeNonPerfect = counts.filter((p) => p.gamesPlayed > 0 && p.gamesPlayed < numDays);
  const minGames = activeNonPerfect.length > 0 ? Math.min(...activeNonPerfect.map((p) => p.gamesPlayed)) : 0;
  const mia =
    activeNonPerfect.length > 0
      ? activeNonPerfect
          .filter((p) => p.gamesPlayed === minGames)
          .map((p) => ({
            discordId: p.discordId,
            username: p.username,
            gamesPlayed: p.gamesPlayed,
          }))
      : [];

  let mostImproved: {
    discordId: string;
    username: string;
    improvement: number;
    currAvg: number;
    prevAvg: number;
  } | null = null;
  for (const p of allPlayers) {
    const currAvg = db.getPlayerCurrentMonthAvg(p.id, year, month);
    const prevAvg = db.getPlayerPrevMonthAvg(p.id, year, month);
    if (currAvg !== null && prevAvg !== null) {
      const imp = currAvg - prevAvg;
      if (imp > 0 && (!mostImproved || imp > mostImproved.improvement)) {
        mostImproved = {
          discordId: p.discord_id,
          username: p.username,
          improvement: imp,
          currAvg,
          prevAvg,
        };
      }
    }
  }

  return {
    year,
    month,
    period,
    daysInMonth: numDays,
    drops: MONTH_DROPS,
    isCurrentMonth: period === currPeriod,
    standings,
    highlights,
    awards: {
      mostImproved,
      getALife,
      mia,
    },
  };
}

function buildAllTimePayload() {
  const standings = db.getAllTimeLeaderboard().map((row, idx) => ({
    rank: idx + 1,
    discordId: row.discord_id,
    username: row.username,
    bestScore: row.best_score,
    avgScore: row.avg_score,
    totalScore: row.total,
    gamesPlayed: row.games_played,
    isSeededOnly: row.discord_id.startsWith("seed:"),
  }));

  const shameBoard = db.getAllTimeLowestLeaderboard().map((row, idx) => ({
    rank: idx + 1,
    discordId: row.discord_id,
    username: row.username,
    worstScore: row.worst_score,
    avgScore: row.avg_score,
    gamesPlayed: row.games_played,
  }));

  return { standings, shameBoard };
}

function computeHandicapForDate(gameDate: string) {
  const allPlayers = db.getAllPlayers();
  const teamMap = teams.isTeamBattleActive() ? db.getTeamMapForDate(gameDate) : {};
  const qualifying: {
    player: db.PlayerRow;
    personalAvg: number;
    scoreRow: db.ScoreRow;
  }[] = [];

  for (const p of allPlayers) {
    if (db.getPlayerGameCount(p.id) < MIN_HANDICAP_GAMES) continue;
    const rolling = db.getPlayerRollingAvg(p.id, HANDICAP_WINDOW_DAYS);
    if (rolling === null) continue;
    const scoreRow = db.getScore(p.id, gameDate);
    if (!scoreRow || scoreRow.is_legacy === 1) continue;
    qualifying.push({ player: p, personalAvg: rolling, scoreRow });
  }

  if (qualifying.length === 0) {
    return {
      gameDate,
      windowDays: HANDICAP_WINDOW_DAYS,
      minGames: MIN_HANDICAP_GAMES,
      groupAvg: null,
      entries: [],
    };
  }

  const groupAvg = qualifying.reduce((sum, q) => sum + q.personalAvg, 0) / qualifying.length;
  const entries = qualifying
    .map((q) => {
      const adjusted = q.scoreRow.final_score + (groupAvg - q.personalAvg);
      return {
        rank: 0,
        playerId: q.player.id,
        discordId: q.player.discord_id,
        username: q.player.username,
        team: teamMap[q.player.discord_id] ?? null,
        raw: q.scoreRow.final_score,
        personalAvg: q.personalAvg,
        handicapDelta: adjusted - q.scoreRow.final_score,
        adjusted,
        rounds: JSON.parse(q.scoreRow.round_scores) as number[],
        roundEmojis: db.parseRoundEmojis(q.scoreRow.round_emojis),
      };
    })
    .sort((a, b) => b.adjusted - a.adjusted)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  return {
    gameDate,
    windowDays: HANDICAP_WINDOW_DAYS,
    minGames: MIN_HANDICAP_GAMES,
    groupAvg,
    entries,
  };
}

function buildHandicapPayload(dateParam: string | null) {
  const today = mtToday();
  const availableDates = db.getDistinctGameDates();
  if (isIsoDateParam(dateParam)) {
    return computeHandicapForDate(dateParam.trim());
  }
  const todayResult = computeHandicapForDate(today);
  if (todayResult.entries.length > 0 || availableDates.length === 0) {
    return todayResult;
  }
  return computeHandicapForDate(availableDates[0]);
}

function buildEmptyDayBreakdown(
  gameDate: string,
  members: Record<TeamKey, db.WeeklyTeamRow[]>,
): teams.DayBreakdown {
  const makePlayers = (k: TeamKey): teams.DayPlayerAttribution[] =>
    [...members[k]]
      .sort((a, b) => {
        const ra = a.draft_rank ?? Number.MAX_SAFE_INTEGER;
        const rb = b.draft_rank ?? Number.MAX_SAFE_INTEGER;
        if (ra !== rb) return ra - rb;
        return a.username.toLowerCase().localeCompare(b.username.toLowerCase());
      })
      .map((m) => ({
        player_id: m.player_id,
        discord_id: m.discord_id,
        username: m.username,
        draft_rank: m.draft_rank,
        joined_midweek: m.joined_midweek === 1,
        played: false,
        final_score: null,
        rounds: null,
        round_emojis: null,
        chips: [],
        net_points: 0,
      }));

  return {
    game_date: gameDate,
    teams: {
      magma: {
        played: 0,
        roster_size: members.magma.length,
        avg: null,
        team_avg_bonus: 0,
        total: 0,
        events: [],
        players: makePlayers("magma"),
      },
      ocean: {
        played: 0,
        roster_size: members.ocean.length,
        avg: null,
        team_avg_bonus: 0,
        total: 0,
        events: [],
        players: makePlayers("ocean"),
      },
    },
  };
}

function buildTeamsPayload(weekParam: string | null) {
  const today = mtToday();
  const currWeek = getIsoWeek(today);
  const currPeriod = `${currWeek.isoYear}-W${pad2(currWeek.isoWeek)}`;
  const distinctWeeks = db.getDistinctWeeks();

  const parsed = parseIsoWeekParam(weekParam);
  let isoYear: number;
  let isoWeek: number;
  if (parsed) {
    isoYear = parsed.isoYear;
    isoWeek = parsed.isoWeek;
  } else if (db.getWeeklyTeams(currWeek.isoYear, currWeek.isoWeek).length > 0) {
    isoYear = currWeek.isoYear;
    isoWeek = currWeek.isoWeek;
  } else {
    const withTeams = distinctWeeks.find(
      (w) => db.getWeeklyTeams(w.iso_year, w.iso_week).length > 0,
    );
    if (withTeams) {
      isoYear = withTeams.iso_year;
      isoWeek = withTeams.iso_week;
    } else {
      isoYear = currWeek.isoYear;
      isoWeek = currWeek.isoWeek;
    }
  }

  const period = `${isoYear}-W${pad2(isoWeek)}`;
  const [startDate, endDate] = isoWeekDateRange(isoYear, isoWeek);
  const hasResult = db.getWeeklyTeamResult(isoYear, isoWeek) !== null;
  const isFinal = hasResult || period < currPeriod;
  const battle = teams.computeTeamBattle(isoYear, isoWeek, isFinal);
  const active = teams.isTeamBattleActive();

  const rules = {
    dailyWeights: TEAM_DAILY_WEIGHTS,
    weeklyWeights: TEAM_WEEKLY_WEIGHTS,
    teams: TEAMS,
  };

  if (!battle) {
    return {
      active,
      isoYear,
      isoWeek,
      period,
      startDate,
      endDate,
      isFinal,
      battle: null,
      allWeekDays: [],
      weekPlayerSummary: { magma: [], ocean: [] },
      rules,
    };
  }

  const dayMap = new Map(battle.days.map((d) => [d.game_date, d]));
  const allWeekDays = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(startDate, i);
    return dayMap.get(d) ?? buildEmptyDayBreakdown(d, battle.members);
  });

  const buildSummaryForTeam = (k: TeamKey) => {
    return battle.members[k]
      .map((member) => {
        let gamesPlayed = 0;
        let scoreSum = 0;
        let bestScore: number | null = null;
        let totalNetPoints = 0;
        let chipsCount = 0;

        for (const day of battle.days) {
          const p = day.teams[k].players.find((row) => row.discord_id === member.discord_id);
          if (p && p.played && p.final_score !== null) {
            gamesPlayed += 1;
            scoreSum += p.final_score;
            bestScore = bestScore === null ? p.final_score : Math.max(bestScore, p.final_score);
            totalNetPoints += p.net_points;
            chipsCount += p.chips.length;
          }
        }

        return {
          player_id: member.player_id,
          discord_id: member.discord_id,
          username: member.username,
          draft_rank: member.draft_rank,
          draft_avg: member.draft_avg,
          joined_midweek: member.joined_midweek === 1,
          games_played: gamesPlayed,
          avg_score: gamesPlayed > 0 ? scoreSum / gamesPlayed : null,
          best_score: bestScore,
          total_net_points: totalNetPoints,
          chips_count: chipsCount,
        };
      })
      .sort((a, b) => {
        if (b.total_net_points !== a.total_net_points) {
          return b.total_net_points - a.total_net_points;
        }
        return (b.avg_score ?? -1) - (a.avg_score ?? -1);
      });
  };

  return {
    active,
    isoYear,
    isoWeek,
    period,
    startDate,
    endDate,
    isFinal,
    battle,
    allWeekDays,
    weekPlayerSummary: {
      magma: buildSummaryForTeam("magma"),
      ocean: buildSummaryForTeam("ocean"),
    },
    rules,
  };
}

function buildPlayersPayload() {
  const today = mtToday();
  const currWeek = getIsoWeek(today);
  const teamMap = teams.isTeamBattleActive()
    ? db.getTeamMapForWeek(currWeek.isoYear, currWeek.isoWeek)
    : {};
  const bungusId = db.getConfig("current_bungus_id");
  const sexiestId = db.getConfig("sexiest_player_id");

  const players = db
    .getAllPlayers()
    .map((p) => {
      const stats = buildPlayerStats(p.id, today);
      return {
        playerId: p.id,
        discordId: p.discord_id,
        username: p.username,
        isSeededOnly: p.discord_id.startsWith("seed:") && stats.games_played === 0,
        currentTeam: teamMap[p.discord_id] ?? null,
        isBungus: Boolean(bungusId && bungusId === p.discord_id),
        isSexiest: Boolean(sexiestId && sexiestId === p.discord_id),
        stats,
      };
    })
    .filter((p) => !p.isSeededOnly)
    .sort((a, b) => {
      if (b.stats.games_played !== a.stats.games_played) {
        return b.stats.games_played - a.stats.games_played;
      }
      return b.stats.rolling_avg - a.stats.rolling_avg;
    });

  return { players };
}

function buildPlayerProfilePayload(discordId: string) {
  const player = db.getPlayerByDiscordId(discordId);
  if (!player) return null;

  const today = mtToday();
  const currWeek = getIsoWeek(today);
  const currentWeekPeriod = `${currWeek.isoYear}-W${pad2(currWeek.isoWeek)}`;
  const teamBattleActive = teams.isTeamBattleActive();
  const teamMap = teamBattleActive
    ? db.getTeamMapForWeek(currWeek.isoYear, currWeek.isoWeek)
    : {};
  const bungusId = db.getConfig("current_bungus_id");
  const stats = buildPlayerStats(player.id, today);

  const achievements = db.getPlayerAchievements(player.id).map((a) => {
    let parsedMeta: Record<string, unknown> | null = null;
    if (a.metadata) {
      try {
        parsedMeta = JSON.parse(a.metadata) as Record<string, unknown>;
      } catch {
        parsedMeta = null;
      }
    }
    return {
      id: a.id,
      type: a.achievement_type,
      period: a.period,
      metadata: parsedMeta,
      createdAt: a.created_at,
    };
  });

  const allLiveScores = db.getPlayerAllScores(player.id);
  const scoresByWeek = new Map<
    string,
    { isoYear: number; isoWeek: number; scoreByDate: Map<string, number> }
  >();
  for (const s of allLiveScores) {
    const wk = getIsoWeek(s.game_date);
    const weekPeriod = `${wk.isoYear}-W${pad2(wk.isoWeek)}`;
    let bucket = scoresByWeek.get(weekPeriod);
    if (!bucket) {
      bucket = { isoYear: wk.isoYear, isoWeek: wk.isoWeek, scoreByDate: new Map() };
      scoresByWeek.set(weekPeriod, bucket);
    }
    bucket.scoreByDate.set(s.game_date, s.final_score);
  }

  const droppedDates = new Set<string>();
  for (const { isoYear, isoWeek, scoreByDate } of scoresByWeek.values()) {
    const [startDate] = isoWeekDateRange(isoYear, isoWeek);
    const slots = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(startDate, i);
      return { date, val: scoreByDate.get(date) ?? -1, i };
    }).sort((a, b) => (a.val !== b.val ? a.val - b.val : a.i - b.i));
    for (const slot of slots.slice(0, WEEK_DROPS)) {
      if (slot.val >= 0) droppedDates.add(slot.date);
    }
  }

  const recentGames = allLiveScores
    .slice()
    .reverse()
    .map((s) => {
      const wk = getIsoWeek(s.game_date);
      return {
        gameDate: s.game_date,
        finalScore: s.final_score,
        rounds: JSON.parse(s.round_scores) as number[],
        roundEmojis: db.parseRoundEmojis(s.round_emojis),
        isoWeek: wk.isoWeek,
        weekPeriod: `${wk.isoYear}-W${pad2(wk.isoWeek)}`,
        countedInWeekly: !droppedDates.has(s.game_date),
      };
    });

  // Include legacy personal best if they have no live games yet
  const allScoresIncludingLegacy = db.getPlayerScores(player.id, 1);
  const legacyBest =
    stats.games_played === 0 && allScoresIncludingLegacy[0]?.is_legacy === 1
      ? allScoresIncludingLegacy[0].final_score
      : null;

  return {
    playerId: player.id,
    discordId: player.discord_id,
    username: player.username,
    today,
    currentWeekPeriod,
    currentTeam: teamMap[player.discord_id] ?? null,
    isBungus: Boolean(bungusId && bungusId === player.discord_id),
    isSexiest: db.getConfig("sexiest_player_id") === player.discord_id,
    teamBattleActive,
    legacyBest,
    stats,
    achievements,
    recentGames,
  };
}

export function createWebRequestHandler(
  staticDir = path.resolve(process.cwd(), "dist/public"),
): (req: IncomingMessage, res: ServerResponse) => void {
  const resolvedStaticRoot = path.resolve(staticDir);

  return (req: IncomingMessage, res: ServerResponse) => {
    const method = (req.method ?? "GET").toUpperCase();
    const headOnly = method === "HEAD";
    if (method !== "GET" && !headOnly) {
      sendJson(res, 405, { error: "method_not_allowed" });
      return;
    }

    let url: URL;
    try {
      url = new URL(req.url ?? "/", "http://localhost");
    } catch {
      sendJson(res, 400, { error: "bad_request" }, headOnly);
      return;
    }

    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/api/health") {
      sendJson(res, 200, { ok: true }, headOnly);
      return;
    }

    if (pathname.startsWith("/api/")) {
      const headerKey = req.headers["x-maptap-key"];
      const candidate =
        (typeof headerKey === "string" ? headerKey : undefined) ?? url.searchParams.get("k");
      if (!verifyWebAccessKey(candidate)) {
        sendJson(res, 401, { error: "unauthorized" }, headOnly);
        return;
      }

      try {
        if (pathname === "/api/meta") {
          sendJson(res, 200, buildMetaPayload(), headOnly);
          return;
        }
        if (pathname === "/api/daily") {
          sendJson(res, 200, buildDailyPayload(url.searchParams.get("date")), headOnly);
          return;
        }
        if (pathname === "/api/weekly") {
          sendJson(res, 200, buildWeeklyPayload(url.searchParams.get("week")), headOnly);
          return;
        }
        if (pathname === "/api/monthly") {
          sendJson(res, 200, buildMonthlyPayload(url.searchParams.get("month")), headOnly);
          return;
        }
        if (pathname === "/api/alltime") {
          sendJson(res, 200, buildAllTimePayload(), headOnly);
          return;
        }
        if (pathname === "/api/handicap") {
          sendJson(res, 200, buildHandicapPayload(url.searchParams.get("date")), headOnly);
          return;
        }
        if (pathname === "/api/teams") {
          sendJson(res, 200, buildTeamsPayload(url.searchParams.get("week")), headOnly);
          return;
        }
        if (pathname === "/api/players") {
          sendJson(res, 200, buildPlayersPayload(), headOnly);
          return;
        }
        if (pathname.startsWith("/api/players/")) {
          const discordId = decodeURIComponent(pathname.slice("/api/players/".length));
          const profile = discordId ? buildPlayerProfilePayload(discordId) : null;
          if (!profile) {
            sendJson(res, 404, { error: "player_not_found" }, headOnly);
            return;
          }
          sendJson(res, 200, profile, headOnly);
          return;
        }

        sendJson(res, 404, { error: "not_found" }, headOnly);
        return;
      } catch (err) {
        console.error(`API error handling ${pathname}:`, err);
        sendJson(res, 500, { error: "internal_error" }, headOnly);
        return;
      }
    }

    const relativePath = pathname.replace(/^\/+/, "");
    const candidateFile = path.resolve(resolvedStaticRoot, relativePath);
    if (
      relativePath &&
      candidateFile.startsWith(resolvedStaticRoot + path.sep) &&
      fs.existsSync(candidateFile) &&
      fs.statSync(candidateFile).isFile()
    ) {
      const cacheControl = relativePath.startsWith("assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache";
      sendFile(res, candidateFile, cacheControl, headOnly);
      return;
    }

    const indexPath = path.join(resolvedStaticRoot, "index.html");
    if (fs.existsSync(indexPath)) {
      sendFile(res, indexPath, "no-cache", headOnly);
      return;
    }

    const msg = "Web UI not built yet. Run npm run build:web.";
    res.writeHead(503, {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Length": Buffer.byteLength(msg),
    });
    res.end(headOnly ? undefined : msg);
  };
}

export function createWebServer(staticDir?: string): Server {
  return http.createServer(createWebRequestHandler(staticDir));
}

export async function startWebServer(
  port = Number(process.env.PORT ?? 3000),
  staticDir?: string,
): Promise<Server> {
  const server = createWebServer(staticDir);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "0.0.0.0", () => {
      server.off("error", reject);
      resolve();
    });
  });
  return server;
}
