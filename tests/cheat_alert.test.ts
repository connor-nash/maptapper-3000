import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { EmbedBuilder } from "discord.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeMtDateTime, MAXG_DISCORD_ID, setClockForTests } from "../src/config.js";
import * as db from "../src/database.js";
import { handleMessage, MessageLike } from "../src/handlers/listener.js";

class FakeChannel {
  id = "999";
  sentEmbeds: EmbedBuilder[] = [];
  async send(payload: string | { embeds?: EmbedBuilder[] }): Promise<void> {
    if (typeof payload !== "string" && payload.embeds) {
      this.sentEmbeds.push(...payload.embeds);
    }
  }
}

class FakeMessage implements MessageLike {
  guild = {};
  reactions: string[] = [];
  member: { displayName: string };

  constructor(
    public readonly author: { id: string; bot: boolean; displayName: string },
    public readonly channel: FakeChannel,
    public readonly content: string,
  ) {
    this.member = { displayName: author.displayName };
  }

  async react(emoji: string): Promise<void> {
    this.reactions.push(emoji);
  }
}

function share(monthDay: string, rounds: number[]): string {
  const weights = [1, 1, 2, 3, 3];
  const total = rounds.reduce((s, r, i) => s + r * weights[i], 0);
  const roundsLine = rounds.map((r) => `${r}🔥`).join(" ");
  return `www.maptap.gg ${monthDay}\n${roundsLine}\nFinal score: ${total}`;
}

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maptap-cheat-"));
  db.setDbPathForTests(path.join(tempDir, "test.db"));
  db.initDb();
  db.setConfig("score_channel_id", "999");
  setClockForTests(() => makeMtDateTime("2026-12-02", 12, 0));
});

afterEach(() => {
  setClockForTests(null);
  db.setDbPathForTests(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("MaxG cheat alert prank", () => {
  it("fires once only when MaxG scores above 930", async () => {
    const channel = new FakeChannel();
    const maxg = { id: MAXG_DISCORD_ID, bot: false, displayName: "MaxG" };
    const other = { id: "1234567890", bot: false, displayName: "Connor" };

    const msgOther = new FakeMessage(other, channel, share("December 1", [98, 98, 98, 98, 98]));
    await handleMessage(msgOther);
    expect(msgOther.reactions).not.toContain("🚨");
    expect(channel.sentEmbeds.some((e) => e.toJSON().title === "🚨 CHEATING DETECTED")).toBe(false);

    const msg930 = new FakeMessage(maxg, channel, share("December 1", [93, 93, 93, 93, 93]));
    await handleMessage(msg930);
    expect(msg930.reactions).not.toContain("🚨");
    expect(channel.sentEmbeds.some((e) => e.toJSON().title === "🚨 CHEATING DETECTED")).toBe(false);

    const msg945 = new FakeMessage(maxg, channel, share("December 2", [93, 93, 93, 93, 98]));
    await handleMessage(msg945);
    expect(msg945.reactions).toContain("✅");
    expect(msg945.reactions).toContain("🚨");

    const cheatEmbeds = channel.sentEmbeds.filter((e) => e.toJSON().title === "🚨 CHEATING DETECTED");
    expect(cheatEmbeds).toHaveLength(1);
    const json = cheatEmbeds[0].toJSON();
    expect(json.description).toContain("945");
    expect(json.footer?.text).not.toContain("Case #");
    expect(json.footer?.text).toContain("Confidence:");

    const player = db.getPlayerByDiscordId(MAXG_DISCORD_ID)!;
    const saved = db.getScore(player.id, "2026-12-02");
    expect(saved?.final_score).toBe(945);

    const msg960 = new FakeMessage(maxg, channel, share("December 3", [96, 96, 96, 96, 96]));
    await handleMessage(msg960);
    expect(msg960.reactions).not.toContain("🚨");
    expect(
      channel.sentEmbeds.filter((e) => e.toJSON().title === "🚨 CHEATING DETECTED"),
    ).toHaveLength(1);
  });
});
