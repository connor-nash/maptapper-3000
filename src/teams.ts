import type { Guild, GuildMember, Role } from "discord.js";
import * as ach from "./achievements.js";
import {
  getIsoWeek,
  MtDateTime,
  mtNow,
  pad2,
  TEAM_BATTLE_LAUNCH_STR,
  TEAM_DAILY_WEIGHTS,
  TEAM_WEEKLY_WEIGHTS,
  TeamKey,
  TEAMS,
} from "./config.js";
import * as db from "./database.js";

export type DayEvent = [points: number, description: string, shortLabel: string];

export interface PlayerPointChip {
  points: number;
  label: string;
}

export interface DayPlayerAttribution {
  player_id: number;
  discord_id: string;
  username: string;
  draft_rank: number | null;
  joined_midweek: boolean;
  played: boolean;
  final_score: number | null;
  rounds: number[] | null;
  round_emojis: (string | null)[] | null;
  chips: PlayerPointChip[];
  net_points: number;
}

export interface DayTeamBreakdown {
  played: number;
  roster_size: number;
  avg: number | null;
  team_avg_bonus: number;
  total: number;
  events: DayEvent[];
  players: DayPlayerAttribution[];
}

export interface DayBreakdown {
  game_date: string;
  teams: Record<TeamKey, DayTeamBreakdown>;
}

export interface BonusEntry {
  key: "team_avg" | "high_game" | "clutch_r5" | "weekly_bungus" | "lost_bud";
  emoji: string;
  label: string;
  weight: number;
  magma_val?: number;
  ocean_val?: number;
  magma_holder?: db.ScoreWithPlayerRow | null;
  ocean_holder?: db.ScoreWithPlayerRow | null;
  detail?: {
    score: number;
    holders: { username: string; team: TeamKey; game_date: string; round?: number }[];
  } | null;
  magma_pts: number;
  ocean_pts: number;
  outcome: "magma" | "ocean" | "tie" | "none";
}

export interface TeamBattle {
  iso_year: number;
  iso_week: number;
  members: Record<TeamKey, db.WeeklyTeamRow[]>;
  days: DayBreakdown[];
  bonuses: BonusEntry[];
  running_points: Record<TeamKey, number>;
  bonus_points: Record<TeamKey, number>;
  magma_points: number;
  ocean_points: number;
  winner: TeamKey | null;
  tiebreaker_used: boolean;
  total_games: number;
}

export function isTeamBattleActive(now?: MtDateTime): boolean {
  const current = now ?? mtNow();
  const stamp = `${current.dateStr}T${pad2(current.hour)}:${pad2(current.minute)}`;
  return stamp >= TEAM_BATTLE_LAUNCH_STR;
}

export function draftWeeklyTeams(
  isoYear: number,
  isoWeek: number,
  prevYear: number,
  prevWeek: number,
): db.WeeklyTeamRow[] {
  const existing = db.getWeeklyTeams(isoYear, isoWeek);
  if (existing.length > 0) return existing;

  const prevScores = db.computeWeeklyScores(prevYear, prevWeek);
  const eligible = prevScores.filter((p) => p.games_played > 0);
  if (eligible.length < 2) return [];

  eligible.sort((a, b) => {
    if (b.weekly_avg !== a.weekly_avg) return b.weekly_avg - a.weekly_avg;
    if (b.games_played !== a.games_played) return b.games_played - a.games_played;
    if (b.best_score !== a.best_score) return b.best_score - a.best_score;
    return a.username.toLowerCase().localeCompare(b.username.toLowerCase());
  });

  const entries = eligible.map((player, idx) => ({
    player_id: player.player_id,
    team_key: (idx % 4 === 0 || idx % 4 === 3 ? "magma" : "ocean") as TeamKey,
    draft_rank: idx + 1,
    draft_avg: player.weekly_avg,
    joined_midweek: false,
  }));

  db.saveWeeklyTeamRoster(isoYear, isoWeek, entries);
  return db.getWeeklyTeams(isoYear, isoWeek);
}

export function assignLatecomer(
  isoYear: number,
  isoWeek: number,
  playerId: number,
): TeamKey | null {
  const roster = db.getWeeklyTeams(isoYear, isoWeek);
  if (roster.length === 0) return null;
  if (roster.some((r) => r.player_id === playerId)) return null;

  const magma = roster.filter((r) => r.team_key === "magma");
  const ocean = roster.filter((r) => r.team_key === "ocean");

  let teamKey: TeamKey;
  if (magma.length < ocean.length) {
    teamKey = "magma";
  } else if (ocean.length < magma.length) {
    teamKey = "ocean";
  } else {
    const magmaStrength = magma.reduce((s, r) => s + r.draft_avg, 0);
    const oceanStrength = ocean.reduce((s, r) => s + r.draft_avg, 0);
    teamKey = magmaStrength <= oceanStrength ? "magma" : "ocean";
  }

  db.saveWeeklyTeamMember(isoYear, isoWeek, playerId, teamKey, null, 0.0, true);
  return teamKey;
}

function scorePositive(
  magmaVal: number,
  oceanVal: number,
  weight: number,
): [number, number, "magma" | "ocean" | "tie"] {
  if (Math.abs(magmaVal - oceanVal) < 1e-9) {
    const half = Math.trunc(weight / 2);
    return [half, half, "tie"];
  }
  if (magmaVal > oceanVal) return [weight, 0, "magma"];
  return [0, weight, "ocean"];
}

function scoreSingleOffender(
  hasMagma: boolean,
  hasOcean: boolean,
  weight: number,
): [number, number, "magma" | "ocean" | "tie" | "none"] {
  if (hasMagma && hasOcean) {
    const half = Math.trunc(weight / 2);
    return [half, half, "tie"];
  }
  if (hasMagma) return [weight, 0, "magma"];
  if (hasOcean) return [0, weight, "ocean"];
  return [0, 0, "none"];
}

interface Top3Result {
  teamSummary: Record<TeamKey, [number, [number, number][]]>;
  playerAwards: Map<string, { rank: number; points: number; tied: boolean }>;
}

function dailyTop3Awards(
  dayScores: db.ScoreWithPlayerRow[],
  memberTeam: Record<string, TeamKey>,
  prizes: number[],
): Top3Result {
  const ranked = [...dayScores].sort((a, b) => b.final_score - a.final_score);
  const awards: Record<TeamKey, [number, number, number][]> = { magma: [], ocean: [] };
  const playerAwards = new Map<string, { rank: number; points: number; tied: boolean }>();

  let idx = 0;
  while (idx < ranked.length && idx < prizes.length) {
    const score = ranked[idx].final_score;
    const tieGroup = [ranked[idx]];
    while (
      idx + tieGroup.length < ranked.length &&
      ranked[idx + tieGroup.length].final_score === score
    ) {
      tieGroup.push(ranked[idx + tieGroup.length]);
    }

    const pool = prizes.slice(idx, idx + tieGroup.length).reduce((s, p) => s + p, 0);
    const eachPts = Math.floor(pool / tieGroup.length);
    if (eachPts > 0) {
      const rank = idx + 1;
      const tied = tieGroup.length > 1;
      for (const row of tieGroup) {
        const tk = memberTeam[row.discord_id];
        awards[tk].push([rank, score, eachPts]);
        playerAwards.set(row.discord_id, { rank, points: eachPts, tied });
      }
    }
    idx += tieGroup.length;
  }

  return {
    teamSummary: {
      magma: [
        awards.magma.reduce((s, x) => s + x[2], 0),
        awards.magma.map((x) => [x[0], x[1]]),
      ],
      ocean: [
        awards.ocean.reduce((s, x) => s + x[2], 0),
        awards.ocean.map((x) => [x[0], x[1]]),
      ],
    },
    playerAwards,
  };
}

function formatTop3Label(places: [number, number][]): string {
  if (
    places.length === 3 &&
    places[0][0] === 1 &&
    places[1][0] === 2 &&
    places[2][0] === 3
  ) {
    const scores = places.map(([, s]) => s).join(", ");
    return `Top 3 sweep (${scores})`;
  }
  const parts = places.map(([r, s]) => `#${r} (${s})`);
  return `${parts.join(" & ")} ${parts.length === 1 ? "score" : "scores"}`;
}

function computeDayBreakdown(
  gameDate: string,
  dayScores: db.ScoreWithPlayerRow[],
  members: Record<TeamKey, db.WeeklyTeamRow[]>,
  memberTeam: Record<string, TeamKey>,
): DayBreakdown {
  const dw = TEAM_DAILY_WEIGHTS;
  const byTeam: Record<TeamKey, db.ScoreWithPlayerRow[]> = { magma: [], ocean: [] };
  for (const row of dayScores) {
    const tk = memberTeam[row.discord_id];
    if (tk) byTeam[tk].push(row);
  }

  const avgs: Record<TeamKey, number | null> = {
    magma:
      byTeam.magma.length > 0
        ? byTeam.magma.reduce((s, r) => s + r.final_score, 0) / byTeam.magma.length
        : null,
    ocean:
      byTeam.ocean.length > 0
        ? byTeam.ocean.reduce((s, r) => s + r.final_score, 0) / byTeam.ocean.length
        : null,
  };

  const events: Record<TeamKey, DayEvent[]> = { magma: [], ocean: [] };
  const teamAvgBonus: Record<TeamKey, number> = { magma: 0, ocean: 0 };

  const mAvg = avgs.magma ?? 0.0;
  const oAvg = avgs.ocean ?? 0.0;
  if (mAvg > oAvg) {
    teamAvgBonus.magma = dw.dailyAvgWin;
    events.magma.push([dw.dailyAvgWin, "Beat Ocean's daily average", "beat team avg"]);
  } else if (oAvg > mAvg) {
    teamAvgBonus.ocean = dw.dailyAvgWin;
    events.ocean.push([dw.dailyAvgWin, "Beat Magma's daily average", "beat team avg"]);
  } else if (byTeam.magma.length > 0 && byTeam.ocean.length > 0) {
    const half = Math.trunc(dw.dailyAvgWin / 2);
    teamAvgBonus.magma = half;
    teamAvgBonus.ocean = half;
    events.magma.push([half, "Tied daily average", "tied team avg"]);
    events.ocean.push([half, "Tied daily average", "tied team avg"]);
  }

  const { teamSummary: top3, playerAwards: top3ByPlayer } = dailyTop3Awards(
    dayScores,
    memberTeam,
    dw.dailyTop3,
  );
  for (const k of ["magma", "ocean"] as const) {
    const [pts, places] = top3[k];
    if (pts > 0) {
      const label = formatTop3Label(places);
      events[k].push([pts, label, label.toLowerCase()]);
    }
  }

  const playerChips = new Map<string, PlayerPointChip[]>();
  const addChip = (discordId: string, chip: PlayerPointChip) => {
    const list = playerChips.get(discordId);
    if (list) list.push(chip);
    else playerChips.set(discordId, [chip]);
  };

  for (const [discordId, award] of top3ByPlayer.entries()) {
    addChip(discordId, {
      points: award.points,
      label: award.tied ? `T-#${award.rank}` : `#${award.rank}`,
    });
  }

  for (const k of ["magma", "ocean"] as const) {
    let count100 = 0;
    let count950 = 0;
    let count1000 = 0;
    const fumbleNames: string[] = [];

    for (const s of byTeam[k]) {
      const rounds = JSON.parse(s.round_scores) as number[];
      const player100s = rounds.filter((r) => r === 100).length;
      count100 += player100s;
      if (player100s > 0) {
        addChip(s.discord_id, {
          points: player100s * dw.perfectRound,
          label: player100s === 1 ? "100 Rd" : `100 Rd ×${player100s}`,
        });
      }

      if (s.final_score === 1000) {
        count1000 += 1;
        addChip(s.discord_id, { points: dw.score1000, label: "Perfect 1000" });
      } else if (s.final_score >= 950) {
        count950 += 1;
        addChip(s.discord_id, { points: dw.score950, label: "950+" });
      }

      if (ach.isFumble(rounds)[0]) {
        fumbleNames.push(s.username);
        addChip(s.discord_id, { points: dw.fumble, label: "Fumble" });
      }
    }

    if (count100 > 0) {
      const pts = count100 * dw.perfectRound;
      const noun = count100 === 1 ? "perfect 100" : "perfect 100s";
      const short = `${count100} perfect${count100 > 1 ? "s" : ""}`;
      events[k].push([pts, `${count100} ${noun}`, short]);
    }

    const bigPts = count950 * dw.score950 + count1000 * dw.score1000;
    if (bigPts > 0) {
      const bigTotal = count950 + count1000;
      let desc: string;
      let short: string;
      if (count1000 > 0 && count950 > 0) {
        desc = `${count1000} perfect 1000 & ${count950} of 950+`;
        short = `${bigTotal} huge games`;
      } else if (count1000 > 0) {
        desc = `${count1000} perfect 1000${count1000 > 1 ? "s" : ""}`;
        short = desc;
      } else {
        desc = `${count950} game${count950 > 1 ? "s" : ""} of 950+`;
        short = `${count950}× 950+`;
      }
      events[k].push([bigPts, desc, short]);
    }

    if (fumbleNames.length > 0) {
      const fPts = fumbleNames.length * dw.fumble;
      const namesStr = fumbleNames.join(", ");
      const noun = fumbleNames.length === 1 ? "fumble" : "fumbles";
      events[k].push([fPts, `${fumbleNames.length} ${noun} (${namesStr})`, `${fumbleNames.length} ${noun}`]);
    }
  }

  if (dayScores.length > 0) {
    const minScore = Math.min(...dayScores.map((s) => s.final_score));
    const worst = dayScores.filter((s) => s.final_score === minScore);
    const hasM = worst.some((s) => memberTeam[s.discord_id] === "magma");
    const hasO = worst.some((s) => memberTeam[s.discord_id] === "ocean");
    const [bM, bO] = scoreSingleOffender(hasM, hasO, dw.dailyBungus);
    for (const [k, pts] of [
      ["magma", bM],
      ["ocean", bO],
    ] as const) {
      if (pts < 0) {
        const teamOffenders = worst.filter((s) => memberTeam[s.discord_id] === k);
        const names = teamOffenders.map((s) => s.username).join(", ");
        events[k].push([pts, `Worst score of the day (${names} ${minScore})`, `worst game (${minScore})`]);

        // Split integer points across offenders on this team so team_avg_bonus + sum(net_points) === team.total.
        const count = teamOffenders.length;
        const base = Math.trunc(pts / count);
        let rem = pts - base * count;
        const tiedWorst = worst.length > 1;
        for (const offender of teamOffenders) {
          const step = rem !== 0 ? (rem < 0 ? -1 : 1) : 0;
          rem -= step;
          addChip(offender.discord_id, {
            points: base + step,
            label: tiedWorst ? "Worst score (tie)" : "Worst score",
          });
        }
      }
    }
  }

  const buildPlayers = (k: TeamKey): DayPlayerAttribution[] => {
    const scoreByDiscordId = new Map<string, db.ScoreWithPlayerRow>();
    for (const s of byTeam[k]) scoreByDiscordId.set(s.discord_id, s);

    const list: DayPlayerAttribution[] = members[k].map((m) => {
      const s = scoreByDiscordId.get(m.discord_id);
      if (!s) {
        return {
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
        };
      }
      const chips = playerChips.get(m.discord_id) ?? [];
      return {
        player_id: m.player_id,
        discord_id: m.discord_id,
        username: m.username,
        draft_rank: m.draft_rank,
        joined_midweek: m.joined_midweek === 1,
        played: true,
        final_score: s.final_score,
        rounds: JSON.parse(s.round_scores) as number[],
        round_emojis: db.parseRoundEmojis(s.round_emojis),
        chips,
        net_points: chips.reduce((sum, c) => sum + c.points, 0),
      };
    });

    list.sort((a, b) => {
      if (a.played !== b.played) return a.played ? -1 : 1;
      if (a.played && b.played && b.final_score !== a.final_score) {
        return (b.final_score ?? 0) - (a.final_score ?? 0);
      }
      const ra = a.draft_rank ?? Number.MAX_SAFE_INTEGER;
      const rb = b.draft_rank ?? Number.MAX_SAFE_INTEGER;
      if (!a.played && !b.played && ra !== rb) return ra - rb;
      return a.username.toLowerCase().localeCompare(b.username.toLowerCase());
    });

    return list;
  };

  return {
    game_date: gameDate,
    teams: {
      magma: {
        played: byTeam.magma.length,
        roster_size: members.magma.length,
        avg: avgs.magma,
        team_avg_bonus: teamAvgBonus.magma,
        total: events.magma.reduce((s, e) => s + e[0], 0),
        events: events.magma,
        players: buildPlayers("magma"),
      },
      ocean: {
        played: byTeam.ocean.length,
        roster_size: members.ocean.length,
        avg: avgs.ocean,
        team_avg_bonus: teamAvgBonus.ocean,
        total: events.ocean.reduce((s, e) => s + e[0], 0),
        events: events.ocean,
        players: buildPlayers("ocean"),
      },
    },
  };
}

export function computeTeamBattle(
  isoYear: number,
  isoWeek: number,
  includeBonuses = true,
): TeamBattle | null {
  const roster = db.getWeeklyTeams(isoYear, isoWeek);
  if (roster.length === 0) return null;

  const members: Record<TeamKey, db.WeeklyTeamRow[]> = {
    magma: roster.filter((r) => r.team_key === "magma"),
    ocean: roster.filter((r) => r.team_key === "ocean"),
  };
  if (members.magma.length === 0 || members.ocean.length === 0) return null;

  const memberTeam: Record<string, TeamKey> = {};
  for (const r of roster) memberTeam[r.discord_id] = r.team_key;

  const weekScores = db.getScoresForWeek(isoYear, isoWeek);
  const teamScores: Record<TeamKey, db.ScoreWithPlayerRow[]> = { magma: [], ocean: [] };
  const byDate = new Map<string, db.ScoreWithPlayerRow[]>();

  for (const row of weekScores) {
    const tk = memberTeam[row.discord_id];
    if (tk) {
      teamScores[tk].push(row);
      const list = byDate.get(row.game_date);
      if (list) list.push(row);
      else byDate.set(row.game_date, [row]);
    }
  }

  const days = [...byDate.keys()]
    .sort()
    .map((d) => computeDayBreakdown(d, byDate.get(d)!, members, memberTeam));

  const runningPoints: Record<TeamKey, number> = {
    magma: days.reduce((s, d) => s + d.teams.magma.total, 0),
    ocean: days.reduce((s, d) => s + d.teams.ocean.total, 0),
  };

  const allTeamScores = [...teamScores.magma, ...teamScores.ocean];
  const totalGames = allTeamScores.length;
  const gameAvg: Record<TeamKey, number> = {
    magma:
      teamScores.magma.length > 0
        ? teamScores.magma.reduce((s, r) => s + r.final_score, 0) / teamScores.magma.length
        : 0,
    ocean:
      teamScores.ocean.length > 0
        ? teamScores.ocean.reduce((s, r) => s + r.final_score, 0) / teamScores.ocean.length
        : 0,
  };

  const ww = TEAM_WEEKLY_WEIGHTS;
  const highGame: Record<TeamKey, db.ScoreWithPlayerRow | null> = {
    magma: teamScores.magma.reduce<db.ScoreWithPlayerRow | null>(
      (best, r) => (!best || r.final_score > best.final_score ? r : best),
      null,
    ),
    ocean: teamScores.ocean.reduce<db.ScoreWithPlayerRow | null>(
      (best, r) => (!best || r.final_score > best.final_score ? r : best),
      null,
    ),
  };

  const clutchR5: Record<TeamKey, number> = { magma: 0, ocean: 0 };
  for (const k of ["magma", "ocean"] as const) {
    const r5 = teamScores[k].map((s) => (JSON.parse(s.round_scores) as number[])[4]);
    clutchR5[k] = r5.length > 0 ? r5.reduce((a, b) => a + b, 0) / r5.length : 0;
  }

  let bungusInfo: BonusEntry["detail"] = null;
  const hasBungus: Record<TeamKey, boolean> = { magma: false, ocean: false };
  if (allTeamScores.length > 0) {
    const minGame = Math.min(...allTeamScores.map((s) => s.final_score));
    const worstGames = allTeamScores.filter((s) => s.final_score === minGame);
    for (const s of worstGames) hasBungus[memberTeam[s.discord_id]] = true;
    bungusInfo = {
      score: minGame,
      holders: worstGames.map((s) => ({
        username: s.username,
        team: memberTeam[s.discord_id],
        game_date: s.game_date,
      })),
    };
  }

  let lostBudInfo: BonusEntry["detail"] = null;
  const hasLostBud: Record<TeamKey, boolean> = { magma: false, ocean: false };
  if (allTeamScores.length > 0) {
    let minRound = 101;
    let worstRounds: [db.ScoreWithPlayerRow, number][] = [];
    for (const s of allTeamScores) {
      const rounds = JSON.parse(s.round_scores) as number[];
      for (let i = 0; i < rounds.length; i++) {
        if (rounds[i] < minRound) {
          minRound = rounds[i];
          worstRounds = [[s, i + 1]];
        } else if (rounds[i] === minRound) {
          worstRounds.push([s, i + 1]);
        }
      }
    }
    for (const [s] of worstRounds) hasLostBud[memberTeam[s.discord_id]] = true;
    lostBudInfo = {
      score: minRound,
      holders: worstRounds.map(([s, round]) => ({
        username: s.username,
        team: memberTeam[s.discord_id],
        round,
        game_date: s.game_date,
      })),
    };
  }

  let ptsAvg: [number, number, BonusEntry["outcome"]] = [0, 0, "none"];
  let ptsHigh: [number, number, BonusEntry["outcome"]] = [0, 0, "none"];
  let ptsR5: [number, number, BonusEntry["outcome"]] = [0, 0, "none"];
  let ptsBungus: [number, number, BonusEntry["outcome"]] = [0, 0, "none"];
  let ptsBud: [number, number, BonusEntry["outcome"]] = [0, 0, "none"];

  if (totalGames > 0) {
    ptsAvg = scorePositive(gameAvg.magma, gameAvg.ocean, ww.teamAvg);
    ptsHigh = scorePositive(
      highGame.magma?.final_score ?? 0,
      highGame.ocean?.final_score ?? 0,
      ww.highGame,
    );
    ptsR5 = scorePositive(clutchR5.magma, clutchR5.ocean, ww.clutchR5);
    ptsBungus = scoreSingleOffender(hasBungus.magma, hasBungus.ocean, ww.weeklyBungus);
    ptsBud = scoreSingleOffender(hasLostBud.magma, hasLostBud.ocean, ww.lostBud);
  }

  const bonuses: BonusEntry[] = [
    {
      key: "team_avg",
      emoji: "🏆",
      label: "Best week avg",
      weight: ww.teamAvg,
      magma_val: gameAvg.magma,
      ocean_val: gameAvg.ocean,
      magma_pts: ptsAvg[0],
      ocean_pts: ptsAvg[1],
      outcome: ptsAvg[2],
    },
    {
      key: "high_game",
      emoji: "⚡",
      label: "Best game",
      weight: ww.highGame,
      magma_holder: highGame.magma,
      ocean_holder: highGame.ocean,
      magma_pts: ptsHigh[0],
      ocean_pts: ptsHigh[1],
      outcome: ptsHigh[2],
    },
    {
      key: "clutch_r5",
      emoji: "🎯",
      label: "Best Round 5 avg",
      weight: ww.clutchR5,
      magma_val: clutchR5.magma,
      ocean_val: clutchR5.ocean,
      magma_pts: ptsR5[0],
      ocean_pts: ptsR5[1],
      outcome: ptsR5[2],
    },
    {
      key: "weekly_bungus",
      emoji: "💩",
      label: "Worst game",
      weight: ww.weeklyBungus,
      detail: bungusInfo,
      magma_pts: ptsBungus[0],
      ocean_pts: ptsBungus[1],
      outcome: ptsBungus[2],
    },
    {
      key: "lost_bud",
      emoji: "🪓",
      label: "Worst round",
      weight: ww.lostBud,
      detail: lostBudInfo,
      magma_pts: ptsBud[0],
      ocean_pts: ptsBud[1],
      outcome: ptsBud[2],
    },
  ];

  const bonusPoints: Record<TeamKey, number> = includeBonuses
    ? {
        magma: bonuses.reduce((s, b) => s + b.magma_pts, 0),
        ocean: bonuses.reduce((s, b) => s + b.ocean_pts, 0),
      }
    : { magma: 0, ocean: 0 };

  const magmaPoints = runningPoints.magma + bonusPoints.magma;
  const oceanPoints = runningPoints.ocean + bonusPoints.ocean;

  let winner: TeamKey | null = null;
  let tiebreakerUsed = false;
  if (totalGames > 0) {
    if (magmaPoints > oceanPoints) {
      winner = "magma";
    } else if (oceanPoints > magmaPoints) {
      winner = "ocean";
    } else if (Math.abs(gameAvg.magma - gameAvg.ocean) >= 1e-9) {
      winner = gameAvg.magma > gameAvg.ocean ? "magma" : "ocean";
      tiebreakerUsed = true;
    }
  }

  return {
    iso_year: isoYear,
    iso_week: isoWeek,
    members,
    days,
    bonuses,
    running_points: runningPoints,
    bonus_points: bonusPoints,
    magma_points: magmaPoints,
    ocean_points: oceanPoints,
    winner,
    tiebreaker_used: tiebreakerUsed,
    total_games: totalGames,
  };
}

export function getDailyTeamBattle(gameDate: string): {
  iso_year: number;
  iso_week: number;
  game_date: string;
  battle: TeamBattle;
  day: DayBreakdown | null;
} | null {
  if (!isTeamBattleActive()) return null;
  const { isoYear, isoWeek } = getIsoWeek(gameDate);
  const battle = computeTeamBattle(isoYear, isoWeek, false);
  if (!battle) return null;
  const day = battle.days.find((d) => d.game_date === gameDate) ?? null;
  return { iso_year: isoYear, iso_week: isoWeek, game_date: gameDate, battle, day };
}

async function ensureTeamRoles(guild: Guild): Promise<Record<TeamKey, Role>> {
  const roles = {} as Record<TeamKey, Role>;
  for (const key of ["magma", "ocean"] as const) {
    const info = TEAMS[key];
    let role = guild.roles.cache.find((r) => r.name === info.roleName);
    if (!role) {
      role = await guild.roles.create({
        name: info.roleName,
        color: info.color,
        hoist: true,
        reason: "MapTapper 3000 weekly team battle",
      });
    } else if (!role.hoist || role.color !== info.color) {
      role = await role.edit({
        color: info.color,
        hoist: true,
        reason: "MapTapper 3000 weekly team role sync",
      });
    }
    roles[key] = role;
  }
  return roles;
}

export async function syncTeamRoles(
  guild: Guild | null | undefined,
  roster: db.WeeklyTeamRow[],
): Promise<void> {
  if (!guild) return;
  let roles: Record<TeamKey, Role>;
  try {
    roles = await ensureTeamRoles(guild);
  } catch (err) {
    console.warn(`Unable to create or update team roles in guild ${guild.id}:`, err);
    return;
  }

  const desired = new Map<string, TeamKey>();
  for (const r of roster) desired.set(String(r.discord_id), r.team_key);
  const teamRoleIds = new Set([roles.magma.id, roles.ocean.id]);

  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    const targetKey = desired.get(String(member.id));
    const targetRole = targetKey ? roles[targetKey] : null;
    const toRemove = [...member.roles.cache.values()].filter(
      (r) => teamRoleIds.has(r.id) && r.id !== targetRole?.id,
    );
    try {
      if (toRemove.length > 0) {
        await member.roles.remove(toRemove, "Weekly team draft sync");
      }
      if (targetRole && !member.roles.cache.has(targetRole.id)) {
        await member.roles.add(targetRole, "Weekly team draft sync");
      }
    } catch (err) {
      console.warn(`Unable to update team roles for member ${member.id}:`, err);
    }
  }
}

export async function assignMemberTeamRole(member: GuildMember | null | undefined, teamKey: TeamKey): Promise<void> {
  if (!member || !member.guild) return;
  try {
    const roles = await ensureTeamRoles(member.guild);
    const targetRole = roles[teamKey];
    const otherRoles = (["magma", "ocean"] as const)
      .filter((k) => k !== teamKey && member.roles.cache.has(roles[k].id))
      .map((k) => roles[k]);
    if (otherRoles.length > 0) {
      await member.roles.remove(otherRoles, "Mid-week team draft");
    }
    if (!member.roles.cache.has(targetRole.id)) {
      await member.roles.add(targetRole, "Mid-week team draft");
    }
  } catch (err) {
    console.warn(`Unable to assign mid-week team role for member ${member.id}:`, err);
  }
}
