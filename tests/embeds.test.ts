import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { EmbedBuilder } from "discord.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pad2 } from "../src/config.js";
import * as db from "../src/database.js";
import * as embeds from "../src/embeds.js";

const DISCORD_EMBED_TOTAL_LIMIT = 6000;

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maptap-embeds-"));
  db.setDbPathForTests(path.join(tempDir, "test.db"));
  db.initDb();
});

afterEach(() => {
  db.setDbPathForTests(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function scoreRow(i: number) {
  return {
    username: `PlayerWithAVeryLongName${pad2(i)}`,
    final_score: 1000 - i,
    round_scores: JSON.stringify([100, 100, 100, 100, 100 - i]),
  };
}

function alltimeRow(i: number) {
  return {
    discord_id: String(i),
    username: `player_${pad2(i)}`,
    total: (1000 - i) * 10,
    best_score: 1000 - i,
    avg_score: 800.0,
    games_played: 100,
  };
}

function embedTotalLength(embed: EmbedBuilder): number {
  const data = embed.toJSON();
  let total = (data.title?.length ?? 0) + (data.description?.length ?? 0);
  if (data.footer?.text) total += data.footer.text.length;
  for (const f of data.fields ?? []) {
    total += f.name.length + f.value.length;
  }
  return total;
}

function assertWithinDiscordLimits(embed: EmbedBuilder): void {
  const fields = embed.toJSON().fields ?? [];
  expect(fields.every((f) => f.value.length <= 1024)).toBe(true);
  expect(fields.length).toBeLessThanOrEqual(25);
  expect(embedTotalLength(embed)).toBeLessThanOrEqual(DISCORD_EMBED_TOTAL_LIMIT);
}

describe("embed size limits", () => {
  it("splits daily leaderboard across fields with many players", () => {
    const rows = Array.from({ length: 40 }, (_, i) => scoreRow(i));
    const embed = embeds.dailyLeaderboardEmbed("2026-11-15", rows);
    assertWithinDiscordLimits(embed);
    const fields = embed.toJSON().fields ?? [];
    expect(fields.length).toBeGreaterThan(1);
    const rendered = fields.map((f) => f.value).join("\n");
    expect(rendered).toContain("PlayerWithAVeryLongName39");
  });

  it("caps all-time leaderboard at top 15", () => {
    const rows = Array.from({ length: 60 }, (_, i) => alltimeRow(i));
    const embed = embeds.allTimeLeaderboardEmbed(rows);
    assertWithinDiscordLimits(embed);
    const rendered = (embed.toJSON().fields ?? []).map((f) => f.value).join("\n");
    expect(rendered).toContain("player_14");
    expect(rendered).not.toContain("player_15");
    expect(rendered).toContain("and 45 more");
  });

  it("keeps weekly and monthly embeds with 60 players within Discord limits", () => {
    const weekly = Array.from({ length: 60 }, (_, i) => ({
      player_id: i,
      discord_id: String(i),
      username: `p${i}`,
      weekly_score: 4000,
      weekly_avg: 800.0,
      best_score: 900,
      games_played: 7,
    }));
    const monthly = Array.from({ length: 60 }, (_, i) => ({
      discord_id: String(i),
      username: `p${i}`,
      monthly_score: 18000,
      monthly_avg: 800.0,
      best_score: 900,
      games_played: 30,
    }));
    assertWithinDiscordLimits(embeds.weeklyLeaderboardEmbed(2026, 46, weekly));
    assertWithinDiscordLimits(embeds.monthlyLeaderboardEmbed(2026, 11, monthly));
  });
});
