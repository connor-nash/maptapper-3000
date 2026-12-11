import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeMtDateTime, setClockForTests } from "../src/config.js";
import * as db from "../src/database.js";
import * as embeds from "../src/embeds.js";
import { buildWebUrl, getWebAccessKey } from "../src/web/links.js";
import { seedPreviewDatabase } from "../src/web/preview.js";
import { createWebRequestHandler } from "../src/web/server.js";

interface MockRes {
  statusCode: number;
  headers: Record<string, string | number>;
  body: string;
}

function invokeHandler(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
  url: string,
  headers: Record<string, string> = {},
  method = "GET",
): MockRes {
  let statusCode = 200;
  let resHeaders: Record<string, string | number> = {};
  const chunks: Buffer[] = [];

  const req = { url, headers, method } as unknown as IncomingMessage;
  const res = {
    writeHead(code: number, hdrs?: Record<string, string | number>) {
      statusCode = code;
      if (hdrs) resHeaders = hdrs;
      return res;
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return res;
    },
  } as unknown as ServerResponse;

  handler(req, res);
  return {
    statusCode,
    headers: resHeaders,
    body: Buffer.concat(chunks).toString("utf8"),
  };
}

let tempDir: string;
let staticDir: string;
let origAccessKey: string | undefined;
let origBaseUrl: string | undefined;

beforeEach(() => {
  origAccessKey = process.env.WEB_ACCESS_KEY;
  origBaseUrl = process.env.WEB_BASE_URL;
  delete process.env.WEB_ACCESS_KEY;
  delete process.env.WEB_BASE_URL;
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maptap-web-"));
  staticDir = path.join(tempDir, "dist-web");
  fs.mkdirSync(path.join(staticDir, "assets"), { recursive: true });
  fs.writeFileSync(path.join(staticDir, "index.html"), "<!doctype html><html><body>OK</body></html>");
  fs.writeFileSync(path.join(staticDir, "assets", "app.js"), "console.log('ok');");

  db.setDbPathForTests(path.join(tempDir, "test.db"));
  db.initDb();
});

afterEach(() => {
  setClockForTests(null);
  db.setDbPathForTests(null);
  if (origAccessKey === undefined) delete process.env.WEB_ACCESS_KEY;
  else process.env.WEB_ACCESS_KEY = origAccessKey;
  if (origBaseUrl === undefined) delete process.env.WEB_BASE_URL;
  else process.env.WEB_BASE_URL = origBaseUrl;
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("Companion Web API & Passcode Deep Links", () => {
  it("protects /api/* with passcode key while keeping /api/health and SPA routes public", () => {
    const handler = createWebRequestHandler(staticDir);
    const key = getWebAccessKey();

    const health = invokeHandler(handler, "/api/health");
    expect(health.statusCode).toBe(200);
    expect(JSON.parse(health.body)).toEqual({ ok: true });

    const unauth = invokeHandler(handler, "/api/daily");
    expect(unauth.statusCode).toBe(401);

    const wrongKey = invokeHandler(handler, "/api/daily?k=wrong");
    expect(wrongKey.statusCode).toBe(401);

    const byHeader = invokeHandler(handler, "/api/meta", { "x-maptap-key": key });
    expect(byHeader.statusCode).toBe(200);

    const byQuery = invokeHandler(handler, `/api/meta?k=${encodeURIComponent(key)}`);
    expect(byQuery.statusCode).toBe(200);

    const spa = invokeHandler(handler, "/daily/2026-12-10");
    expect(spa.statusCode).toBe(200);
    expect(spa.body).toContain("<!doctype html>");

    const asset = invokeHandler(handler, "/assets/app.js");
    expect(asset.statusCode).toBe(200);
    expect(asset.body).toContain("console.log");
  });

  it("returns exact stored roundEmojis and null when omitted", () => {
    setClockForTests(() => makeMtDateTime("2026-12-10", 12, 0));
    const p1 = db.upsertPlayer("u1", "EmojiPlayer");
    const p2 = db.upsertPlayer("u2", "PlainPlayer");

    db.insertScore(p1, "2026-12-10", [100, 92, 85, 69, 0], 777, false, [
      "🎯",
      "🔥",
      "🎉",
      "🤨",
      "🪿",
    ]);
    db.insertScore(p2, "2026-12-10", [90, 90, 90, 90, 90], 900, false, null);
    expect(db.updateScoreEmojisIfMissing(p2, "2026-12-10", ["🔥", "🔥", "🔥", "🔥", "🔥"])).toBe(true);
    // Already populated should not overwrite
    expect(db.updateScoreEmojisIfMissing(p1, "2026-12-10", ["🎉", "🎉", "🎉", "🎉", "🎉"])).toBe(false);

    const p3 = db.upsertPlayer("u3", "NullEmojiPlayer");
    db.insertScore(p3, "2026-12-10", [80, 80, 80, 80, 80], 800, false, null);

    const handler = createWebRequestHandler(staticDir);
    const res = invokeHandler(handler, "/api/daily?date=2026-12-10", {
      "x-maptap-key": getWebAccessKey(),
    });
    expect(res.statusCode).toBe(200);
    const data = JSON.parse(res.body) as {
      scores: { username: string; roundEmojis: (string | null)[] | null }[];
    };

    expect(data.scores.find((s) => s.username === "EmojiPlayer")?.roundEmojis).toEqual([
      "🎯",
      "🔥",
      "🎉",
      "🤨",
      "🪿",
    ]);
    expect(data.scores.find((s) => s.username === "PlainPlayer")?.roundEmojis).toEqual([
      "🔥",
      "🔥",
      "🔥",
      "🔥",
      "🔥",
    ]);
    expect(data.scores.find((s) => s.username === "NullEmojiPlayer")?.roundEmojis).toBeNull();
  });

  it("serves seeded preview teams (8v7 dynamic rosters), attribution invariants, and player profile", () => {
    setClockForTests(() => makeMtDateTime("2026-12-11", 12, 0));
    const seeded = seedPreviewDatabase();
    const handler = createWebRequestHandler(staticDir);
    const hdrs = { "x-maptap-key": getWebAccessKey() };

    const teamsRes = JSON.parse(
      invokeHandler(handler, `/api/teams?week=${seeded.currWeekPeriod}`, hdrs).body,
    ) as {
      isFinal: boolean;
      battle: {
        members: { magma: unknown[]; ocean: unknown[] };
        days: {
          teams: Record<
            "magma" | "ocean",
            {
              roster_size: number;
              team_avg_bonus: number;
              total: number;
              players: { net_points: number }[];
            }
          >;
        }[];
      };
    };

    expect(teamsRes.isFinal).toBe(false);
    expect(teamsRes.battle.members.magma.length + teamsRes.battle.members.ocean.length).toBe(15);
    expect(teamsRes.battle.members.magma.length).not.toBe(10);

    for (const d of teamsRes.battle.days) {
      for (const k of ["magma", "ocean"] as const) {
        const td = d.teams[k];
        const sum = td.players.reduce((s, p) => s + p.net_points, 0);
        expect(td.team_avg_bonus + sum).toBe(td.total);
      }
    }

    const profileRes = invokeHandler(handler, "/api/players/1001", hdrs);
    expect(profileRes.statusCode).toBe(200);
    const profile = JSON.parse(profileRes.body) as {
      username: string;
      recentGames: unknown[];
      achievements: unknown[];
    };
    expect(profile.username).toBe("Connor");
    expect(profile.recentGames.length).toBeGreaterThan(0);
    expect(profile.achievements.length).toBeGreaterThan(0);
  });

  it("builds passcode deep-link URLs and compact teaser buttons", () => {
    const key = getWebAccessKey();
    const localUrl = buildWebUrl("/daily/2026-12-10");
    expect(localUrl).toBe(
      `http://lvh.me:3000/daily/2026-12-10?k=${encodeURIComponent(key)}`,
    );

    process.env.WEB_BASE_URL = "http://localhost:3000";
    expect(buildWebUrl("/daily/2026-12-10")).toBe(localUrl);

    process.env.WEB_BASE_URL = "https://maptapper-3000.fly.dev";
    const url = buildWebUrl("/teams/2026-W50", { day: "2026-12-10" });
    expect(url).toBe(
      `https://maptapper-3000.fly.dev/teams/2026-W50?k=${encodeURIComponent(key)}&day=2026-12-10`,
    );

    const row = embeds.buildLinkRow([{ label: "Open Full Recap", emoji: "🗺️", url }]).toJSON();
    expect(row.components).toHaveLength(1);
    const btn = row.components[0];
    expect("url" in btn && btn.url).toBe(url);

    const teaser = embeds
      .dailyMorningTeaserEmbed("2026-12-10", [
        { username: "A", round_scores: "[100,100,100,100,100]", final_score: 1000 },
        { username: "B", round_scores: "[90,90,90,90,90]", final_score: 900 },
        { username: "C", round_scores: "[80,80,80,80,80]", final_score: 800 },
        { username: "D", round_scores: "[70,70,70,70,70]", final_score: 700 },
      ])
      .toJSON();
    expect(teaser.description).toContain("A");
    expect(teaser.description).not.toContain("D —");
    expect(teaser.description).toContain("+ 1 more player");
  });
});
