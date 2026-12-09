import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { EmbedBuilder } from "discord.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as ach from "../src/achievements.js";
import { buildHandicapEntries } from "../src/commands/index.js";
import { makeMtDateTime, pad2, setClockForTests } from "../src/config.js";
import * as db from "../src/database.js";
import { Scheduler } from "../src/handlers/scheduler.js";

class FakeChannel {
  embeds: EmbedBuilder[] = [];
  async send(payload: { embeds: EmbedBuilder[] }): Promise<void> {
    this.embeds.push(...payload.embeds);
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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maptap-todo-"));
  db.setDbPathForTests(path.join(tempDir, "test.db"));
  db.initDb();
});

afterEach(() => {
  setClockForTests(null);
  db.setDbPathForTests(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("TODO.md bug fixes", () => {
  it("excludes Get a Life players from MIA in monthly achievements", () => {
    const p1 = db.upsertPlayer("1", "NoLife");
    for (let d = 1; d <= 30; d++) {
      db.insertScore(p1, `2026-11-${pad2(d)}`, [90, 90, 90, 90, 90], 900);
    }

    const res = ach.checkMonthlyAchievements(2026, 11);
    const types = res.map((r) => r.type);
    expect(types).toContain("get_a_life");
    expect(types).not.toContain("mia");
    expect(db.hasAchievement(p1, "get_a_life", "2026-11")).toBe(true);
    expect(db.hasAchievement(p1, "mia", "2026-11")).toBe(false);
  });

  it("excludes legacy scores from cumulative score milestone checks", () => {
    db.seedScore("seed:OldPro", "OldPro", 99_500);
    db.linkPlayer("OldPro", "111");
    const player = db.getPlayerByDiscordId("111")!;
    db.insertScore(player.id, "2026-12-01", [90, 90, 90, 90, 90], 900);

    expect(db.getPlayerCumulativeScore(player.id)).toBe(900);
    const immediate = ach.checkImmediateAchievements(
      player.id,
      [90, 90, 90, 90, 90],
      900,
      "2026-12-01",
    );
    expect(immediate.some((a) => a.type === "score_milestone")).toBe(false);
  });

  it("initializes missing last_top3 from DB without posting a bogus shakeup", async () => {
    db.setConfig("score_channel_id", "123");
    db.seedScore("seed:Alice", "Alice", 995);
    db.seedScore("seed:Bob", "Bob", 980);

    const ch = new FakeChannel();
    await new Scheduler(new FakeClient(ch)).checkShakeupCatchup();

    expect(ch.embeds).toEqual([]);
    const saved = JSON.parse(db.getConfig("last_top3")!) as { username: string; best_score: number }[];
    expect(saved).toEqual([
      { username: "Alice", best_score: 995 },
      { username: "Bob", best_score: 980 },
    ]);
  });

  it("clears last_top3 and current_bungus_id on reset while keeping score_channel_id", () => {
    db.setConfig("score_channel_id", "123");
    db.setConfig("last_top3", JSON.stringify([{ username: "Alice", best_score: 995 }]));
    db.setConfig("current_bungus_id", "999");

    db.resetAllData();

    expect(db.getConfig("score_channel_id")).toBe("123");
    expect(db.getConfig("last_top3")).toBeNull();
    expect(db.getConfig("current_bungus_id")).toBeNull();
  });

  it("computes Handicap groupAvg strictly from qualifying players who posted today", () => {
    setClockForTests(() => makeMtDateTime("2026-12-10", 12, 0));

    const pToday1 = db.upsertPlayer("1", "TodayLow");
    const pToday2 = db.upsertPlayer("2", "TodayHigh");
    const pAbsent = db.upsertPlayer("3", "SkippedToday");

    for (let d = 1; d <= 5; d++) {
      db.insertScore(pToday1, `2026-12-${pad2(d)}`, [80, 80, 80, 80, 80], 800);
      db.insertScore(pToday2, `2026-12-${pad2(d)}`, [90, 90, 90, 90, 90], 900);
      db.insertScore(pAbsent, `2026-12-${pad2(d)}`, [60, 60, 60, 60, 60], 600);
    }

    db.insertScore(pToday1, "2026-12-10", [80, 80, 80, 80, 80], 800);
    db.insertScore(pToday2, "2026-12-10", [90, 90, 90, 90, 90], 900);

    // Group avg of today's players: ((800*6)/6 + (900*6)/6) / 2 = 850 (NOT skewed by pAbsent's 600!)
    const entries = buildHandicapEntries("2026-12-10");
    expect(entries).toHaveLength(2);
    expect(entries.find((e) => e.username === "TodayLow")?.adjusted).toBeCloseTo(850, 6);
    expect(entries.find((e) => e.username === "TodayHigh")?.adjusted).toBeCloseTo(850, 6);
  });
});
