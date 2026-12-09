import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { EmbedBuilder } from "discord.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeMtDateTime, setClockForTests } from "../src/config.js";
import * as db from "../src/database.js";
import { Scheduler } from "../src/handlers/scheduler.js";

class FakeChannel {
  sent: string[] = [];
  guild = null;

  constructor(private readonly failTitles: string[] = []) {}

  async send(payload: { embeds: EmbedBuilder[] }): Promise<void> {
    const title = payload.embeds[0]?.toJSON().title ?? "";
    if (this.failTitles.some((t) => title.includes(t))) {
      throw new Error("Discord said no");
    }
    this.sent.push(title);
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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maptap-sched-"));
  db.setDbPathForTests(path.join(tempDir, "test.db"));
  db.initDb();
  db.setConfig("score_channel_id", "123");
});

afterEach(() => {
  setClockForTests(null);
  db.setDbPathForTests(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function runSummaries(dateStr: string, channel: FakeChannel): Promise<void> {
  setClockForTests(() => makeMtDateTime(dateStr, 7, 0));
  const sched = new Scheduler(new FakeClient(channel));
  await sched.postPendingSummaries();
}

describe("Scheduler", () => {
  it("does not block weekly or monthly when daily fails", async () => {
    const channel = new FakeChannel(["Daily"]);
    await runSummaries("2026-12-01", channel);

    expect(db.isSummaryPosted("daily", "2026-11-30")).toBe(false);
    expect(db.isSummaryPosted("weekly", "2026-W48")).toBe(true);
    expect(db.isSummaryPosted("monthly", "2026-11")).toBe(true);
    expect(channel.sent.some((t) => t.includes("Weekly"))).toBe(true);
    expect(channel.sent.some((t) => t.includes("Monthly"))).toBe(true);
  });

  it("retries failed daily on next run", async () => {
    await runSummaries("2026-12-01", new FakeChannel(["Daily"]));
    const channel = new FakeChannel();
    await runSummaries("2026-12-01", channel);

    expect(db.isSummaryPosted("daily", "2026-11-30")).toBe(true);
    expect(channel.sent).toHaveLength(1);
  });

  it("posts missed Monday weekly on Tuesday", async () => {
    const channel = new FakeChannel();
    await runSummaries("2026-11-17", channel);
    expect(db.isSummaryPosted("weekly", "2026-W46")).toBe(true);
  });

  it("does not repost anything once marked", async () => {
    await runSummaries("2026-11-17", new FakeChannel());
    const channel = new FakeChannel();
    await runSummaries("2026-11-17", channel);
    expect(channel.sent).toEqual([]);
  });

  it("respects 7:00 AM MT guard during startupCatchup", async () => {
    const chEarly = new FakeChannel();
    setClockForTests(() => makeMtDateTime("2026-12-03", 0, 1));
    await new Scheduler(new FakeClient(chEarly)).startupCatchup();
    expect(chEarly.sent).toEqual([]);
    expect(db.isSummaryPosted("daily", "2026-12-02")).toBe(false);

    const chSeven = new FakeChannel();
    setClockForTests(() => makeMtDateTime("2026-12-03", 7, 0));
    await new Scheduler(new FakeClient(chSeven)).startupCatchup();
    expect(db.isSummaryPosted("daily", "2026-12-02")).toBe(true);
    expect(chSeven.sent.some((t) => t.includes("Daily"))).toBe(true);
  });
});
