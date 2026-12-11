import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ActionRowBuilder, ButtonBuilder, EmbedBuilder } from "discord.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildSlashCommands } from "../src/commands/index.js";
import { makeMtDateTime, setClockForTests } from "../src/config.js";
import * as db from "../src/database.js";
import * as embeds from "../src/embeds.js";
import { Scheduler } from "../src/handlers/scheduler.js";
import * as teams from "../src/teams.js";

class FakeChannel {
  embeds: EmbedBuilder[] = [];
  components: ActionRowBuilder<ButtonBuilder>[] = [];
  guild = null;
  async send(payload: {
    embeds: EmbedBuilder[];
    components?: ActionRowBuilder<ButtonBuilder>[];
  }): Promise<void> {
    this.embeds.push(...payload.embeds);
    if (payload.components) this.components.push(...payload.components);
  }
}

class FakeClient {
  channels: { cache: Map<string, FakeChannel> };
  constructor(channel: FakeChannel) {
    this.channels = { cache: new Map([["123", channel]]) };
  }
}

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maptap-teams-"));
  db.setDbPathForTests(path.join(tempDir, "test.db"));
  db.initDb();
});

afterEach(() => {
  setClockForTests(null);
  db.setDbPathForTests(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function addPlayer(did: string, name: string): number {
  return db.upsertPlayer(did, name);
}

function addScore(pid: number, gameDate: string, rounds: number[], finalScore: number): void {
  expect(db.insertScore(pid, gameDate, rounds, finalScore)).toBe(true);
}

describe("Weekly Team Battles", () => {
  it("snake-drafts eligible players and excludes 0-game players", () => {
    const pids = [1, 2, 3, 4, 5, 6].map((i) => addPlayer(String(i), `P${i}`));
    const scores = [950, 920, 900, 880, 850];
    for (let i = 0; i < 5; i++) {
      addScore(pids[i], "2026-11-16", [95, 95, 90, 90, 90], scores[i]);
    }

    const roster = teams.draftWeeklyTeams(2026, 48, 2026, 47);
    const byName = Object.fromEntries(roster.map((r) => [r.username, r.team_key]));

    expect(byName).not.toHaveProperty("P6");
    expect(byName).toEqual({
      P1: "magma",
      P2: "ocean",
      P3: "ocean",
      P4: "magma",
      P5: "magma",
    });

    const roster2 = teams.draftWeeklyTeams(2026, 48, 2026, 47);
    expect(roster2).toHaveLength(5);
  });

  it("skips draft when fewer than two players are eligible", () => {
    const pid = addPlayer("1", "Solo");
    addScore(pid, "2026-11-16", [90, 90, 90, 90, 90], 900);
    expect(teams.draftWeeklyTeams(2026, 48, 2026, 47)).toEqual([]);
  });

  it("assigns latecomer to smaller or underdog team", () => {
    const p1 = addPlayer("1", "A");
    const p2 = addPlayer("2", "B");
    const p3 = addPlayer("3", "C");
    const p4 = addPlayer("4", "Late1");
    const p5 = addPlayer("5", "Late2");

    addScore(p1, "2026-11-16", [95, 95, 95, 95, 95], 950);
    addScore(p2, "2026-11-16", [90, 90, 90, 90, 90], 900);
    addScore(p3, "2026-11-16", [85, 85, 85, 85, 85], 850);
    teams.draftWeeklyTeams(2026, 48, 2026, 47);

    expect(teams.assignLatecomer(2026, 48, p4)).toBe("magma");
    expect(teams.assignLatecomer(2026, 48, p5)).toBe("magma");
    expect(teams.assignLatecomer(2026, 48, p4)).toBeNull();
  });

  it("computes hybrid daily points, weekly bonuses, and live vs final embeds", () => {
    const p1 = addPlayer("1", "MagmaAce");
    const p2 = addPlayer("2", "OceanAce");
    const p3 = addPlayer("3", "MagmaTwo");
    const p4 = addPlayer("4", "OceanTwo");

    db.saveWeeklyTeamRoster(2026, 48, [
      { player_id: p1, team_key: "magma", draft_rank: 1, draft_avg: 200.0 },
      { player_id: p3, team_key: "magma", draft_rank: 4, draft_avg: 150.0 },
      { player_id: p2, team_key: "ocean", draft_rank: 2, draft_avg: 190.0 },
      { player_id: p4, team_key: "ocean", draft_rank: 3, draft_avg: 180.0 },
    ]);

    const emptyBattle = teams.computeTeamBattle(2026, 48)!;
    expect(emptyBattle.magma_points).toBe(0);
    expect(emptyBattle.ocean_points).toBe(0);
    expect(emptyBattle.winner).toBeNull();

    addScore(p1, "2026-11-23", [100, 90, 95, 100, 100], 980);
    addScore(p3, "2026-11-23", [100, 100, 100, 100, 10], 730);
    addScore(p2, "2026-11-23", [95, 95, 92, 94, 95], 940);
    addScore(p4, "2026-11-23", [80, 80, 75, 80, 50], 700);

    const battle = teams.computeTeamBattle(2026, 48, true)!;
    expect(battle.running_points.magma).toBe(1700);
    expect(battle.running_points.ocean).toBe(50);

    const bonuses = Object.fromEntries(battle.bonuses.map((b) => [b.key, b]));
    expect(bonuses.team_avg.magma_pts).toBe(2500);
    expect(bonuses.high_game.magma_pts).toBe(1500);
    expect(bonuses.clutch_r5.ocean_pts).toBe(1000);
    expect(bonuses.weekly_bungus.ocean_pts).toBe(-500);
    expect(bonuses.lost_bud.magma_pts).toBe(-300);

    expect(battle.magma_points).toBe(5400);
    expect(battle.ocean_points).toBe(550);
    expect(battle.winner).toBe("magma");

    const finalEmbed = embeds.teamBattleEmbed(2026, 48, battle, true);
    expect(finalEmbed.toJSON().description).toContain("Team Magma wins 5,400 to 550");
    const fieldNames = (finalEmbed.toJSON().fields ?? []).map((f) => f.name);
    expect(fieldNames).toContain("📅 Monday (Nov 23)");
    expect(fieldNames).toContain("🏆 Weekly Bonuses");
    expect(fieldNames).toContain("👥 Rosters");

    const liveBattle = teams.computeTeamBattle(2026, 48, false)!;
    expect(liveBattle.magma_points).toBe(1700);
    expect(liveBattle.ocean_points).toBe(50);
    const liveEmbed = embeds.teamBattleEmbed(2026, 48, liveBattle, false);
    const liveFields = Object.fromEntries(
      (liveEmbed.toJSON().fields ?? []).map((f) => [f.name, f.value]),
    );
    expect(liveFields).toHaveProperty("🏆 Weekly Bonuses (Current Standings)");
    expect(liveFields["🏆 Weekly Bonuses (Current Standings)"]).toContain(
      "only added to the score once the week ends",
    );
  });

  it("excludes inactive teammates from weekly average and splits ties cleanly", () => {
    const p1 = addPlayer("1", "M1");
    const p2 = addPlayer("2", "O1");
    const p3 = addPlayer("3", "M_Inactive");

    db.saveWeeklyTeamRoster(2026, 48, [
      { player_id: p1, team_key: "magma", draft_rank: 1, draft_avg: 180.0 },
      { player_id: p3, team_key: "magma", draft_rank: 3, draft_avg: 170.0 },
      { player_id: p2, team_key: "ocean", draft_rank: 2, draft_avg: 180.0 },
    ]);

    addScore(p1, "2026-11-23", [100, 100, 100, 100, 10], 730);
    addScore(p2, "2026-11-23", [100, 100, 100, 100, 10], 730);

    const battle = teams.computeTeamBattle(2026, 48, true)!;
    const bonuses = Object.fromEntries(battle.bonuses.map((b) => [b.key, b]));
    expect(bonuses.team_avg.magma_val).toBe(730.0);
    expect(bonuses.team_avg.magma_pts).toBe(1250);
    expect(bonuses.team_avg.ocean_pts).toBe(1250);
    expect(bonuses.weekly_bungus.magma_pts).toBe(-250);
    expect(bonuses.weekly_bungus.ocean_pts).toBe(-250);
    expect(bonuses.lost_bud.magma_pts).toBe(-150);
    expect(bonuses.lost_bud.ocean_pts).toBe(-150);

    expect(battle.days[0].teams.magma.total).toBe(675);
    expect(battle.days[0].teams.ocean.total).toBe(675);

    addScore(p1, "2026-11-24", [90, 90, 90, 90, 90], 900);
    const battle2 = teams.computeTeamBattle(2026, 48, true)!;
    const bonuses2 = Object.fromEntries(battle2.bonuses.map((b) => [b.key, b]));
    expect(bonuses2.team_avg.magma_val).toBe(815.0);
    expect(bonuses2.team_avg.magma_pts).toBe(2500);
  });

  it("enforces launch gate and posts rules embed once on first draft", async () => {
    expect(teams.isTeamBattleActive(makeMtDateTime("2026-11-29", 23, 59))).toBe(false);
    expect(teams.isTeamBattleActive(makeMtDateTime("2026-11-30", 6, 59))).toBe(false);
    expect(teams.isTeamBattleActive(makeMtDateTime("2026-11-30", 7, 0))).toBe(true);

    const p1 = addPlayer("1", "Connor");
    const p2 = addPlayer("2", "Zach");
    addScore(p1, "2026-11-27", [95, 95, 95, 95, 95], 950);
    addScore(p2, "2026-11-27", [90, 90, 90, 90, 90], 900);
    db.setConfig("score_channel_id", "123");

    const chPre = new FakeChannel();
    setClockForTests(() => makeMtDateTime("2026-11-29", 12, 0));
    await new Scheduler(new FakeClient(chPre)).postPendingSummaries();
    expect(chPre.embeds.filter((e) => (e.toJSON().title ?? "").includes("Team"))).toEqual([]);
    expect(db.getWeeklyTeams(2026, 48)).toEqual([]);

    const preStats = embeds.playerStatsEmbed(
      "Connor",
      {
        games_played: 1,
        total_score: 950,
        best_score: 950,
        avg_score: 950,
        rolling_avg: 950,
        streak: 1,
        turkeys: 0,
        perfect_scores: 0,
        perfect_rounds: 0,
        fumbles: 0,
        nice_count: 0,
        team_wins: 0,
        team_losses: 0,
        team_ties: 0,
      },
      false,
    );
    expect((preStats.toJSON().fields ?? []).every((f) => f.name !== "⚔️ Team Record")).toBe(true);

    const chLaunch = new FakeChannel();
    setClockForTests(() => makeMtDateTime("2026-11-30", 7, 0));
    await new Scheduler(new FakeClient(chLaunch)).postPendingSummaries();
    const launchTitles = chLaunch.embeds.map((e) => e.toJSON().title ?? "");
    expect(launchTitles.some((t) => t.includes("Week 49 Team Draft"))).toBe(true);
    expect(launchTitles.some((t) => t.includes("How It Works"))).toBe(true);

    addScore(p1, "2026-12-01", [95, 95, 95, 95, 95], 950);
    addScore(p2, "2026-12-01", [90, 90, 90, 90, 90], 900);
    const chNext = new FakeChannel();
    setClockForTests(() => makeMtDateTime("2026-12-07", 7, 0));
    await new Scheduler(new FakeClient(chNext)).postPendingSummaries();
    const nextTitles = chNext.embeds.map((e) => e.toJSON().title ?? "");
    expect(nextTitles.some((t) => t.includes("Team Battle Results") && t.includes("Week 49"))).toBe(
      true,
    );
    expect(nextTitles.some((t) => t.includes("Week 50 Team Draft"))).toBe(true);
    expect(nextTitles.some((t) => t.includes("How It Works"))).toBe(false);
  });

  it("builds slash commands dynamically based on team launch gate and stays within rules embed limits", () => {
    const preCmds = buildSlashCommands(false);
    const preLeaderboard = preCmds.find((c) => c.name === "leaderboard")!;
    const preChoices = ((preLeaderboard.options?.[0] as { choices?: { value: string }[] })
      .choices ?? []
    ).map((c) => c.value);
    expect(preChoices).not.toContain("teams");
    expect(preCmds.some((c) => c.name === "teamrules")).toBe(false);

    const postCmds = buildSlashCommands(true);
    const postLeaderboard = postCmds.find((c) => c.name === "leaderboard")!;
    const postChoices = ((postLeaderboard.options?.[0] as { choices?: { value: string }[] })
      .choices ?? []
    ).map((c) => c.value);
    expect(postChoices).toContain("teams");
    expect(postCmds.some((c) => c.name === "teamrules")).toBe(true);

    const rules = embeds.teamRulesEmbed().toJSON();
    expect((rules.fields ?? []).every((f) => f.value.length <= 1024)).toBe(true);
    const total =
      (rules.title?.length ?? 0) +
      (rules.description?.length ?? 0) +
      (rules.fields ?? []).reduce((s, f) => s + f.name.length + f.value.length, 0);
    expect(total).toBeLessThanOrEqual(6000);
  });

  it("runs full draft -> daily play-by-play -> Monday results -> achievements end-to-end", async () => {
    const p1 = addPlayer("1", "Connor");
    const p2 = addPlayer("2", "Zach");
    addScore(p1, "2026-11-27", [95, 95, 95, 95, 95], 950);
    addScore(p2, "2026-11-27", [90, 90, 90, 90, 90], 900);
    db.setConfig("score_channel_id", "123");

    const ch1 = new FakeChannel();
    setClockForTests(() => makeMtDateTime("2026-11-30", 7, 0));
    await new Scheduler(new FakeClient(ch1)).postPendingSummaries();
    const titles1 = ch1.embeds.map((e) => e.toJSON().title ?? "");
    expect(titles1.some((t) => t.includes("Weekly Recap"))).toBe(true);
    expect(titles1.some((t) => t.includes("Week 49 Team Draft"))).toBe(true);
    expect(titles1.some((t) => t.includes("How It Works"))).toBe(true);

    addScore(p1, "2026-11-30", [100, 90, 95, 95, 95], 965);
    addScore(p2, "2026-11-30", [90, 90, 90, 90, 90], 900);

    const ch2 = new FakeChannel();
    setClockForTests(() => makeMtDateTime("2026-12-01", 7, 0));
    await new Scheduler(new FakeClient(ch2)).postPendingSummaries();

    // 2026-12-01 posts the combined Daily+Teams teaser plus November's Monthly Recap.
    expect(ch2.embeds).toHaveLength(2);
    const dailyTeaser = ch2.embeds
      .find((e) => (e.toJSON().title ?? "").includes("MapTap Daily"))!
      .toJSON();
    expect(dailyTeaser.description).toContain("🌋 Connor");
    expect(dailyTeaser.description).toContain("🌊 Zach");

    const teaserFields = Object.fromEntries(
      (dailyTeaser.fields ?? []).map((f) => [f.name, f.value]),
    );
    expect(teaserFields["⚔️ Week 49 Team Battle"]).toContain("Team Magma");
    expect(teaserFields["⚔️ Week 49 Team Battle"]).toContain("Magma took Monday");

    expect(ch2.components.length).toBeGreaterThanOrEqual(1);
    const buttonUrls = ch2.components[0]
      .toJSON()
      .components.map((c) => ("url" in c ? c.url : ""));
    expect(buttonUrls.some((u) => u.includes("/daily/2026-11-30"))).toBe(true);
    expect(buttonUrls.some((u) => u.includes("/teams/2026-W49"))).toBe(true);

    const ch3 = new FakeChannel();
    setClockForTests(() => makeMtDateTime("2026-12-07", 7, 0));
    await new Scheduler(new FakeClient(ch3)).postPendingSummaries();
    const titles3 = ch3.embeds.map((e) => e.toJSON().title ?? "");
    expect(titles3.some((t) => t.includes("Team Battle Results") && t.includes("Week 49"))).toBe(
      true,
    );
    expect(titles3.some((t) => t.includes("Week 50 Team Draft"))).toBe(true);

    expect(db.getPlayerTeamRecord(p1)).toEqual([1, 0, 0]);
    expect(db.getPlayerTeamRecord(p2)).toEqual([0, 1, 0]);
    expect(db.hasAchievement(p1, "team_champion", "2026-W49")).toBe(true);
    expect(db.hasAchievement(p2, "team_champion", "2026-W49")).toBe(false);

    const statsEmbed = embeds.playerStatsEmbed("Connor", {
      games_played: 2,
      total_score: 1915,
      best_score: 965,
      avg_score: 957.5,
      rolling_avg: 957.5,
      streak: 1,
      turkeys: 0,
      perfect_scores: 0,
      perfect_rounds: 1,
      fumbles: 0,
      nice_count: 0,
      team_wins: 1,
      team_losses: 0,
      team_ties: 0,
    });
    expect(
      (statsEmbed.toJSON().fields ?? []).some(
        (f) => f.name === "⚔️ Team Record" && f.value === "1W – 0L",
      ),
    ).toBe(true);

    const achEmbed = embeds.achievementsEmbed("Connor", db.getPlayerAchievements(p1));
    expect(achEmbed.toJSON().description).toContain("Team Champion");
  });

  it("attributes per-player daily points across uneven dynamic rosters and ties", () => {
    const m1 = addPlayer("m1", "MagmaStar");
    const m2 = addPlayer("m2", "MagmaHelper");
    const m3 = addPlayer("m3", "MagmaAbsent");
    const o1 = addPlayer("o1", "OceanAce");
    const o2 = addPlayer("o2", "OceanSolid");
    const o3 = addPlayer("o3", "OceanTiedLow1");
    const o4 = addPlayer("o4", "OceanTiedLow2");

    db.saveWeeklyTeamRoster(2026, 49, [
      { player_id: m1, team_key: "magma", draft_rank: 1, draft_avg: 950 },
      { player_id: m2, team_key: "magma", draft_rank: 4, draft_avg: 890 },
      { player_id: m3, team_key: "magma", draft_rank: 5, draft_avg: 850 },
      { player_id: o1, team_key: "ocean", draft_rank: 2, draft_avg: 920 },
      { player_id: o2, team_key: "ocean", draft_rank: 3, draft_avg: 900 },
      { player_id: o3, team_key: "ocean", draft_rank: 6, draft_avg: 780 },
      { player_id: o4, team_key: "ocean", draft_rank: 7, draft_avg: 760 },
    ]);

    expect(db.insertScore(m1, "2026-12-01", [100, 95, 95, 95, 95], 955, false, ["🎯", "🔥", "🔥", "🔥", "🔥"])).toBe(true);
    expect(db.insertScore(o1, "2026-12-01", [92, 92, 92, 92, 92], 920, false, ["🔥", "🔥", "🔥", "🔥", "🔥"])).toBe(true);
    expect(db.insertScore(o2, "2026-12-01", [90, 90, 90, 90, 90], 900, false, ["🔥", "🔥", "🔥", "🔥", "🔥"])).toBe(true);
    // 4th overall, 0 perfect 100s, not worst -> 0 individual pts (helped team avg)
    expect(db.insertScore(m2, "2026-12-01", [88, 88, 88, 88, 88], 880, false, ["🎉", "🎉", "🎉", "🎉", "🎉"])).toBe(true);
    // Ocean players tie for worst score of the day (both 700 -> -150 split -75 / -75)
    expect(db.insertScore(o3, "2026-12-01", [70, 70, 70, 70, 70], 700, false, null)).toBe(true);
    expect(db.insertScore(o4, "2026-12-01", [70, 70, 70, 70, 70], 700, false, null)).toBe(true);

    const battle = teams.computeTeamBattle(2026, 49, false)!;
    const day = battle.days[0];
    expect(day.teams.magma.roster_size).toBe(3);
    expect(day.teams.ocean.roster_size).toBe(4);

    for (const k of ["magma", "ocean"] as const) {
      const teamDay = day.teams[k];
      const playerNetSum = teamDay.players.reduce((sum, p) => sum + p.net_points, 0);
      expect(teamDay.team_avg_bonus + playerNetSum).toBe(teamDay.total);
    }

    const star = day.teams.magma.players.find((p) => p.discord_id === "m1")!;
    expect(star.round_emojis).toEqual(["🎯", "🔥", "🔥", "🔥", "🔥"]);
    expect(star.net_points).toBe(700); // +400 (#1) + 200 (950+) + 100 (100 Rd)

    const helper = day.teams.magma.players.find((p) => p.discord_id === "m2")!;
    expect(helper.played).toBe(true);
    expect(helper.chips).toEqual([]);
    expect(helper.net_points).toBe(0);

    const absent = day.teams.magma.players.find((p) => p.discord_id === "m3")!;
    expect(absent.played).toBe(false);
    expect(absent.final_score).toBeNull();
  });
});
