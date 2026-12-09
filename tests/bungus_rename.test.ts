import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Guild } from "discord.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as db from "../src/database.js";
import { handleMemberUpdate } from "../src/handlers/listener.js";
import { Scheduler } from "../src/handlers/scheduler.js";

class FakeMember {
  nickname: string | null;
  edits: (string | null)[] = [];
  guild: FakeGuild | null = null;

  constructor(
    public readonly id: string,
    nick: string | null = null,
    private readonly forbidEdit = false,
  ) {
    this.nickname = nick;
  }

  async setNickname(nick: string | null): Promise<void> {
    if (this.forbidEdit) {
      throw new Error("Missing Permissions");
    }
    this.edits.push(nick);
    const before = new FakeMember(this.id, this.nickname);
    this.nickname = nick;
    if (this.guild) {
      await handleMemberUpdate(before, this, this.guild.client);
    }
  }
}

class FakeChannel {
  messages: string[] = [];
  async send(payload: string | { content?: string }): Promise<void> {
    this.messages.push(typeof payload === "string" ? payload : (payload.content ?? ""));
  }
}

class FakeGuild {
  members: { cache: Map<string, FakeMember> };
  constructor(
    memberList: FakeMember[],
    public readonly client: FakeClient,
  ) {
    const cache = new Map<string, FakeMember>();
    for (const m of memberList) {
      m.guild = this;
      cache.set(m.id, m);
    }
    this.members = { cache };
  }
}

class FakeClient {
  channels: { cache: Map<string, FakeChannel> };
  constructor(channel: FakeChannel) {
    this.channels = { cache: new Map([["999", channel]]) };
  }
}

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maptap-bungus-"));
  db.setDbPathForTests(path.join(tempDir, "test.db"));
  db.initDb();
  db.setConfig("score_channel_id", "999");
});

afterEach(() => {
  db.setDbPathForTests(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function seedWeekScore(discordId: string, username: string, gameDate: string, finalScore: number): void {
  const pid = db.upsertPlayer(discordId, username);
  db.insertScore(pid, gameDate, [50, 50, 50, 50, 50], finalScore);
}

describe("Bungus Jones nickname enforcement", () => {
  it("crowns lowest scorer and sets current_bungus_id", async () => {
    const channel = new FakeChannel();
    const client = new FakeClient(channel);
    const scheduler = new Scheduler(client);
    const m1 = new FakeMember("111");
    const m2 = new FakeMember("222");
    const guild = new FakeGuild([m1, m2], client);

    seedWeekScore("111", "Alice", "2026-11-10", 820);
    seedWeekScore("222", "Bob", "2026-11-12", 508);

    await scheduler.crownBungusJones(guild as unknown as Guild, 2026, 46);
    expect(db.getConfig("current_bungus_id")).toBe("222");
    expect(m2.nickname).toBe("Bungus Jones");
    expect(m1.nickname).toBeNull();
    expect(channel.messages).toEqual([]);
  });

  it("hands over to new Bungus without triggering escape listener", async () => {
    const channel = new FakeChannel();
    const client = new FakeClient(channel);
    const scheduler = new Scheduler(client);
    const oldBungus = new FakeMember("111", "Bungus Jones");
    const newBungus = new FakeMember("222", null);
    const guild = new FakeGuild([oldBungus, newBungus], client);

    db.setConfig("current_bungus_id", "111");
    seedWeekScore("111", "Alice", "2026-11-10", 900);
    seedWeekScore("222", "Bob", "2026-11-12", 450);

    await scheduler.crownBungusJones(guild as unknown as Guild, 2026, 46);
    expect(oldBungus.nickname).toBeNull();
    expect(oldBungus.edits).toEqual([null]);
    expect(newBungus.nickname).toBe("Bungus Jones");
    expect(channel.messages).toEqual([]);
  });

  it("reverts nickname escape attempt and posts No.", async () => {
    const channel = new FakeChannel();
    const client = new FakeClient(channel);
    const victim = new FakeMember("222", "Bungus Jones");
    new FakeGuild([victim], client);

    db.setConfig("current_bungus_id", "222");
    const before = new FakeMember("222", "Bungus Jones");
    victim.nickname = "Real Name";
    await handleMemberUpdate(before, victim, client);

    expect(victim.nickname).toBe("Bungus Jones");
    expect(channel.messages).toEqual(["No."]);
  });

  it("does not crash when nickname edit is forbidden (server owner)", async () => {
    const channel = new FakeChannel();
    const client = new FakeClient(channel);
    const scheduler = new Scheduler(client);
    const owner = new FakeMember("222", null, true);
    const guild = new FakeGuild([owner], client);

    seedWeekScore("222", "Owner", "2026-11-12", 400);
    await scheduler.crownBungusJones(guild as unknown as Guild, 2026, 46);
    expect(owner.nickname).toBeNull();
  });
});
