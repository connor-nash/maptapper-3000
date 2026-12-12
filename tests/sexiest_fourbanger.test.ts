import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as ach from "../src/achievements.js";
import * as db from "../src/database.js";

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maptap-sexiest-"));
  db.setDbPathForTests(path.join(tempDir, "test.db"));
  db.initDb();
});

afterEach(() => {
  db.setDbPathForTests(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function addGame(playerId: number, date: string, rounds: number[]): void {
  const final = rounds.reduce((sum, r, i) => sum + r * [1, 1, 2, 3, 3][i], 0);
  db.insertScore(playerId, date, rounds, final);
}

describe("Sexiest Player Alive", () => {
  it("counts every 69 round, not just games", () => {
    const a = db.upsertPlayer("a", "A");
    addGame(a, "2026-12-01", [69, 69, 80, 80, 80]);
    addGame(a, "2026-12-02", [90, 69, 80, 80, 80]);
    expect(db.getPlayer69Count(a)).toBe(3);
  });

  it("breaks ties by who reached the count first and lets a strict leader take over", () => {
    const a = db.upsertPlayer("a", "A");
    const b = db.upsertPlayer("b", "B");
    addGame(a, "2026-12-02", [69, 69, 69, 80, 80]);
    addGame(b, "2026-12-11", [69, 69, 69, 80, 80]);
    expect(db.getSexiestStandings()[0].username).toBe("A");

    addGame(b, "2026-12-12", [69, 80, 80, 80, 80]);
    const standings = db.getSexiestStandings();
    expect(standings[0].username).toBe("B");
    expect(standings[0].count).toBe(4);
  });

  it("skips the first crowning on paste but announces it from the scheduler, then only on change", () => {
    const a = db.upsertPlayer("a", "A");
    const b = db.upsertPlayer("b", "B");
    addGame(a, "2026-12-02", [69, 80, 80, 80, 80]);

    expect(ach.checkSexiestCrown(false)).toBeNull();
    expect(db.getConfig("sexiest_player_id")).toBeNull();

    const first = ach.checkSexiestCrown(true);
    expect(first?.holder.username).toBe("A");
    expect(first?.previousDiscordId).toBeNull();
    expect(ach.checkSexiestCrown(true)).toBeNull();

    addGame(b, "2026-12-03", [69, 69, 80, 80, 80]);
    const change = ach.checkSexiestCrown(false);
    expect(change?.holder.username).toBe("B");
    expect(change?.previousDiscordId).toBe("a");
  });
});

describe("4 Banger", () => {
  it("records a 4 Banger instead of a Turkey for four or more 100s", () => {
    const p = db.upsertPlayer("p", "P");
    const results = ach.checkImmediateAchievements(p, [100, 100, 100, 100, 88], 988, "2026-12-01");
    expect(results.map((r) => r.type)).toContain("four_banger");
    expect(results.map((r) => r.type)).not.toContain("turkey");
    expect(db.hasAchievement(p, "turkey", "2026-12-01")).toBe(false);
  });

  it("keeps exactly three 100s as a Turkey", () => {
    const p = db.upsertPlayer("p", "P");
    const results = ach.checkImmediateAchievements(p, [100, 100, 100, 80, 80], 880, "2026-12-01");
    expect(results.map((r) => r.type)).toContain("turkey");
    expect(results.map((r) => r.type)).not.toContain("four_banger");
  });

  it("backfills past 4 Bangers once, replacing their Turkeys and leaving 3-hundred Turkeys alone", () => {
    const p = db.upsertPlayer("p", "P");
    addGame(p, "2026-11-21", [100, 100, 100, 96, 100]);
    addGame(p, "2026-11-22", [100, 100, 100, 80, 80]);
    db.recordAchievement(p, "turkey", "2026-11-21", { perfect_rounds: 4 });
    db.recordAchievement(p, "turkey", "2026-11-22", { perfect_rounds: 3 });

    db.runFourBangerBackfill();
    expect(db.hasAchievement(p, "four_banger", "2026-11-21")).toBe(true);
    expect(db.hasAchievement(p, "turkey", "2026-11-21")).toBe(false);
    expect(db.hasAchievement(p, "turkey", "2026-11-22")).toBe(true);

    db.recordAchievement(p, "turkey", "2026-11-21", { perfect_rounds: 4 });
    db.runFourBangerBackfill();
    expect(db.hasAchievement(p, "turkey", "2026-11-21")).toBe(true);
  });
});
