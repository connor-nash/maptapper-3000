import { pathToFileURL } from "node:url";
import * as ach from "../achievements.js";
import {
  addDays,
  getIsoWeek,
  isoWeekDateRange,
  mtToday,
  pad2,
  ROUND_WEIGHTS,
  TeamKey,
  weekdayIndex,
} from "../config.js";
import * as db from "../database.js";
import * as teams from "../teams.js";
import { buildWebUrl } from "./links.js";
import { startWebServer } from "./server.js";

function calcFinal(rounds: number[]): number {
  return rounds.reduce((sum, r, i) => sum + r * ROUND_WEIGHTS[i], 0);
}

interface SeedPlayer {
  discordId: string;
  username: string;
}

const PREVIEW_PLAYERS: SeedPlayer[] = [
  { discordId: "1001", username: "Connor" },
  { discordId: "1002", username: "Zach Coury" },
  { discordId: "1003", username: "pitystomper69" },
  { discordId: "1004", username: "chicken__man." },
  { discordId: "1005", username: "Tyler" },
  { discordId: "1006", username: "Sarah" },
  { discordId: "1007", username: "Alex" },
  { discordId: "1008", username: "Matt" },
  { discordId: "1009", username: "Jake" },
  { discordId: "1010", username: "Hannah" },
  { discordId: "1011", username: "Chris" },
  { discordId: "1012", username: "Mike" },
  { discordId: "1013", username: "Ryan" },
  { discordId: "1014", username: "Dan" },
  { discordId: "1015", username: "Nora" },
];

export function seedPreviewDatabase(): {
  today: string;
  latestDate: string;
  currWeekPeriod: string;
  prevWeekPeriod: string;
} {
  db.initDb();
  db.resetAllData();

  const playerIds = new Map<string, number>();
  for (const p of PREVIEW_PLAYERS) {
    playerIds.set(p.discordId, db.upsertPlayer(p.discordId, p.username));
  }

  const today = mtToday();
  const yesterday = addDays(today, -1);
  const { isoYear: currYear, isoWeek: currWeek } = getIsoWeek(today);
  const [currMon] = isoWeekDateRange(currYear, currWeek);
  const prevWeekAnchor = addDays(currMon, -7);
  const { isoYear: prevYear, isoWeek: prevWeek } = getIsoWeek(prevWeekAnchor);
  const [prevMon] = isoWeekDateRange(prevYear, prevWeek);

  const currPeriod = `${currYear}-W${pad2(currWeek)}`;
  const prevPeriod = `${prevYear}-W${pad2(prevWeek)}`;

  const logScore = (
    discordId: string,
    gameDate: string,
    rounds: number[],
    emojis: (string | null)[] | null,
  ) => {
    const pid = playerIds.get(discordId)!;
    const final = calcFinal(rounds);
    const inserted = db.insertScore(pid, gameDate, rounds, final, false, emojis);
    if (inserted) {
      ach.checkImmediateAchievements(pid, rounds, final, gameDate);
    }
  };

  // Seed a couple prior-month scores so Most Improved has historical contrast.
  const prevMonthDate = addDays(today, -32);
  logScore("1001", prevMonthDate, [82, 84, 80, 81, 83], ["🎉", "🎉", "🎉", "🎉", "🎉"]);
  logScore("1002", prevMonthDate, [88, 86, 85, 87, 89], ["🎉", "🎉", "🎉", "🎉", "🎉"]);
  logScore("1006", prevMonthDate, [74, 72, 76, 75, 78], ["🤨", "🤨", "🎉", "🎉", "🎉"]);

  // Seed prior completed ISO week (14 players drafted 7v7, plus achievements & results).
  const prevPatterns: [string, number[], (string | null)[] | null][] = [
    ["1001", [96, 94, 95, 98, 92], ["🔥", "🔥", "🔥", "🔥", "🔥"]],
    ["1002", [100, 91, 94, 96, 95], ["🎯", "🔥", "🔥", "🔥", "🔥"]],
    ["1003", [92, 95, 90, 94, 96], ["🔥", "🔥", "🔥", "🔥", "🔥"]],
    ["1004", [90, 88, 93, 95, 91], ["🔥", "🎉", "🔥", "🔥", "🔥"]],
    ["1005", [89, 92, 87, 90, 94], ["🎉", "🔥", "🎉", "🔥", "🔥"]],
    ["1006", [94, 89, 92, 91, 95], ["🔥", "🎉", "🔥", "🔥", "🔥"]],
    ["1007", [86, 90, 88, 91, 89], ["🎉", "🔥", "🎉", "🔥", "🎉"]],
    ["1008", [85, 87, 89, 86, 88], ["🎉", "🎉", "🎉", "🎉", "🎉"]],
    ["1009", [82, 84, 86, 85, 87], ["🎉", "🎉", "🎉", "🎉", "🎉"]],
    ["1010", [88, 81, 84, 89, 86], ["🎉", "🎉", "🎉", "🔥", "🎉"]],
    ["1011", [80, 85, 83, 82, 84], ["🎉", "🎉", "🎉", "🎉", "🎉"]],
    ["1012", [78, 72, 75, 68, 42], ["🎉", "🤨", "🎉", "😱", "😱"]],
    ["1013", [84, 79, 82, 80, 83], ["🎉", "🎉", "🎉", "🎉", "🎉"]],
    ["1014", [77, 81, 79, 82, 76], ["🎉", "🎉", "🎉", "🎉", "🎉"]],
  ];

  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const d = addDays(prevMon, dayOffset);
    for (let idx = 0; idx < prevPatterns.length; idx++) {
      const [did, baseRounds, emojis] = prevPatterns[idx];
      if ((dayOffset + idx) % 6 === 5) continue;
      const tweak = ((dayOffset * 3 + idx) % 5) - 2;
      const rounds = baseRounds.map((r, ri) =>
        Math.max(15, Math.min(100, r + (ri === 4 && dayOffset === 2 && did === "1012" ? -25 : tweak))),
      );
      logScore(did, d, rounds, dayOffset === 0 ? null : emojis);
    }
  }

  db.saveWeeklyTeamRoster(
    prevYear,
    prevWeek,
    prevPatterns.map(([did], idx) => ({
      player_id: playerIds.get(did)!,
      team_key: (idx % 4 === 0 || idx % 4 === 3 ? "magma" : "ocean") as TeamKey,
      draft_rank: idx + 1,
      draft_avg: 920 - idx * 14,
    })),
  );
  const prevBattle = teams.computeTeamBattle(prevYear, prevWeek, true);
  if (prevBattle) {
    db.saveWeeklyTeamResult(
      prevYear,
      prevWeek,
      prevBattle.winner,
      prevBattle.magma_points,
      prevBattle.ocean_points,
      prevBattle.tiebreaker_used,
    );
    if (prevBattle.winner) {
      for (const m of prevBattle.members[prevBattle.winner]) {
        db.recordAchievement(m.player_id, "team_champion", prevPeriod, {
          team: prevBattle.winner,
          points:
            prevBattle.winner === "magma"
              ? prevBattle.magma_points
              : prevBattle.ocean_points,
        });
      }
    }
  }
  const prevBungus = db.getWeeklyBungus(prevYear, prevWeek);
  if (prevBungus) {
    db.setConfig("current_bungus_id", prevBungus.discord_id);
  }
  ach.checkWeeklyAchievements(prevYear, prevWeek);

  // Draft current week with dynamic uneven 8 vs 7 teams (14 drafted + 1 mid-week newcomer).
  const draftedCurr = teams.draftWeeklyTeams(currYear, currWeek, prevYear, prevWeek);
  if (draftedCurr.length > 0) {
    teams.assignLatecomer(currYear, currWeek, playerIds.get("1015")!);
  }

  // Seed scores for days of current week up to today.
  const currDayCount = weekdayIndex(today) + 1;

  for (let dayOffset = 0; dayOffset < currDayCount; dayOffset++) {
    const d = addDays(currMon, dayOffset);
    const isLatestFullDay = d === yesterday || (currDayCount === 1 && d === today);

    if (isLatestFullDay) {
      // Showcase full variety on yesterday / latest full recap day:
      // 1000 perfect, 950+, Turkey, country flags, Twinsies, Fumble, Bungus, 0-pt helpers, absent players.
      logScore("1001", d, [100, 100, 100, 100, 100], ["🎯", "🎯", "🎯", "🎯", "🎯"]);
      logScore("1002", d, [100, 92, 95, 97, 94], ["🎯", "🔥", "🔥", "🔥", "🔥"]);
      logScore("1005", d, [89, 95, 98, 91, 96], ["🎉", "🔥", "🔥", "🔥", "🔥"]);
      logScore("1006", d, [91, 85, 94, 88, 100], ["🇬🇧", "🇫🇷", "🇯🇵", "🇺🇸", "🎯"]);
      logScore("1003", d, [90, 92, 90, 91, 92], ["🔥", "🔥", "🔥", "🔥", "🔥"]);
      logScore("1004", d, [90, 92, 90, 91, 92], ["🔥", "🔥", "🔥", "🔥", "🔥"]); // Twinsies!
      logScore("1007", d, [88, 84, 90, 87, 92], ["🎉", "🎉", "🔥", "🎉", "🔥"]); // 0 pts helped avg
      logScore("1008", d, [90, 88, 91, 86, 89], ["🔥", "🎉", "🔥", "🎉", "🎉"]); // 0 pts helped avg
      logScore("1009", d, [82, 85, 88, 69, 91], ["🎉", "🎉", "🎉", "🤨", "🔥"]); // 69!
      logScore("1011", d, [99, 98, 97, 96, 22], ["🔥", "🔥", "🔥", "🔥", "🤯"]); // Fumble!
      logScore("1012", d, [74, 68, 80, 60, 0], ["😱", "😱", "🎉", "😱", "🪿"]); // Worst + Goose egg!
      logScore("1015", d, [84, 80, 86, 82, 85], null); // Legacy emoji-less row contrast
      // 1010 (Hannah), 1013 (Ryan), 1014 (Dan) intentionally did not play this day.
      ach.checkDailyAchievements(d);
    } else if (d === today) {
      // Partial current day in progress
      logScore("1001", d, [95, 94, 96, 97, 95], ["🔥", "🔥", "🔥", "🔥", "🔥"]);
      logScore("1002", d, [98, 90, 95, 94, 96], ["🔥", "🔥", "🔥", "🔥", "🔥"]);
      logScore("1006", d, [91, 88, 93, 95, 92], ["🔥", "🎉", "🔥", "🔥", "🔥"]);
      logScore("1008", d, [87, 90, 88, 86, 91], ["🎉", "🔥", "🎉", "🎉", "🔥"]);
      logScore("1010", d, [85, 89, 90, 84, 88], ["🎉", "🎉", "🔥", "🎉", "🎉"]);
    } else {
      for (let idx = 0; idx < PREVIEW_PLAYERS.length; idx++) {
        const did = PREVIEW_PLAYERS[idx].discordId;
        if ((dayOffset + idx) % 5 === 4) continue;
        const base = Math.max(60, 97 - idx * 2 - ((dayOffset + idx) % 4));
        const rounds = [base, base - 2, base + 1, base - 3, base];
        const emojis = rounds.map((r) => (r >= 100 ? "🎯" : r >= 90 ? "🔥" : r >= 75 ? "🎉" : "😱"));
        logScore(did, d, rounds, emojis);
      }
      ach.checkDailyAchievements(d);
    }
  }

  return {
    today,
    latestDate: db.getDistinctGameDates()[0] ?? today,
    currWeekPeriod: currPeriod,
    prevWeekPeriod: prevPeriod,
  };
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  process.env.DB_PATH = process.env.DB_PATH ?? "preview.db";
  process.env.WEB_ACCESS_KEY = process.env.WEB_ACCESS_KEY ?? "preview";
  const port = Number(process.env.PORT ?? 3000);

  const info = seedPreviewDatabase();
  startWebServer(port).then(() => {
    console.log(`Preview UI server listening on http://localhost:${port}`);
    console.log(`  Daily Boards:  ${buildWebUrl(`/daily/${info.latestDate}`)}`);
    console.log(`  Team Battle:   ${buildWebUrl(`/teams/${info.currWeekPeriod}`)}`);
    console.log(`  Players:       ${buildWebUrl("/players")}`);
  });
}
