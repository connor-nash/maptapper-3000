# MapTapper 3000 — Project Guide

## How We Work

**Before starting any coding task:** Read `ARCHITECTURE.md` to understand how the system currently works. Do not rely on CLAUDE.md alone — ARCHITECTURE.md is the authoritative description of runtime behavior, data flows, and component interactions.

**After making changes:** Always summarize what changed in plain English and explain the real-world impact — what the user will see or experience differently, what behavior changed, what risk was removed. Do not just describe the code.

**When planning:** Explain the plan in real-world terms — what will happen, what will look different, what could go wrong. For any UI feature, include an ASCII mockup before writing any code so the layout is agreed on first.

**When you are wrong or miss something:** Present the fix. No excuses, no spin, no framing a failure as partial success.

**Before diagnosing a problem:** Trace it before asserting. Do not suggest cache clearing, redeployment, or environmental causes until you have ruled out a logic error in the code.

**TODO.md scope:** Code changes only — bugs, features, and ideas that require writing code. No deployment steps, no verification checklists, no testing instructions.

---

## Coding Style

- No comments unless the WHY is genuinely non-obvious. Good names eliminate the need for comments.
- No debug output (extra `console.log` calls, breakpoint artifacts) in production code — remove before committing.
- Don't add features, refactor, or introduce abstractions beyond what the task requires. Three similar lines is better than a premature abstraction.
- Don't add error handling for scenarios that can't happen. Only validate at real system boundaries — user input, external APIs, file I/O.
- Don't design for hypothetical future requirements. Write what the task needs now.
- Prefer editing existing files over creating new ones.

**Project-specific:**
- Never use `new Date()` directly for calendar dates in business logic — always use `mtNow()` / `mtToday()` from `src/config.ts`. The Fly.io server runs UTC; `mtToday()` returns the current date in `America/Denver`.
- `round_scores` is always a JSON string in SQLite. Parse with `JSON.parse()` on every read; serialize with `JSON.stringify()` on every write. Never store or pass it as an array directly across the DB boundary.
- Slash command handlers must call `await interaction.deferReply()` before DB/Discord work, then `await interaction.editReply()`.
- Achievement period keys: immediate = `YYYY-MM-DD` (game date); weekly = `{year}-W{week:02d}`; monthly = `{year:04d}-{month:02d}`.

---

## Project Overview

MapTapper 3000 is a TypeScript Discord bot built on `discord.js` v14 that tracks daily scores for the geography game maptap.gg. Players paste their share text into a configured channel; the bot parses the paste, stores the score, checks for achievements, runs weekly team battles, and posts scheduled leaderboard summaries. It serves a single Discord server with a small group of competitive daily players.

---

## File Map

| File | Role |
|---|---|
| `src/bot.ts` | Entry point. Initializes DB, seeds legacy scores on first boot, registers slash commands, wires Discord events and scheduler. |
| `src/config.ts` | All constants and `mtNow()` / `mtToday()` / ISO date helpers. Single source of truth for timezone, thresholds, milestones, and team weights. |
| `src/database.ts` | All SQLite reads/writes via built-in `node:sqlite`. Schema init, migrations, every query. |
| `src/parser.ts` | Parses raw MapTap share text into a `ParsedScore` object. |
| `src/achievements.ts` | All achievement detection logic (immediate, daily, weekly, monthly). |
| `src/teams.ts` | Weekly snake draft, mid-week latecomers, hybrid play-by-play challenges, launch gate, and Discord team role sync. |
| `src/embeds.ts` | All Discord embed builders. No business logic — formatting only. |
| `src/streak.ts` | Streak calculation and `/mystats` / `/stats` aggregation. |
| `src/commands/index.ts` | Slash command definitions (`/leaderboard`, `/teamrules`, `/mystats`, `/stats`, `/achievements`, `/admin`) and dispatcher. |
| `src/handlers/listener.ts` | `MessageCreate` and `GuildMemberUpdate` handlers (score parsing, Bungus lock, latecomers, immediate achievements, shakeups, MaxG prank). |
| `src/handlers/scheduler.ts` | 60-second tick loop that posts daily/weekly/monthly/team summaries at 7 AM MT, plus startup catch-up. |
| `Dockerfile` | Multi-stage Node 24-slim image building `dist/` and mounting `/app/data` as the persistent SQLite volume. |
| `fly.toml` | Fly.io app config: region, volume mount, `DB_PATH` env var. |
| `.github/workflows/deploy.yml` | GitHub Actions: auto-deploys to Fly.io on every push to `main`. |
| `env.example` | Template for local `.env` file. Only `DISCORD_TOKEN` is required. |
| `SETUP.md` | Human-readable first-time setup guide. |

---

## Deployment

- **Platform:** Fly.io (free tier, `dfw` region), single shared-CPU machine with 1 GB RAM.
- **Database:** SQLite at `/app/data/maptap.db` on a persistent Fly volume named `data`. Never in-memory, never the container filesystem.
- **CI/CD:** GitHub Actions deploys on every push to `main` via `flyctl deploy --remote-only`. The `FLY_API_TOKEN` secret must be set in the GitHub repo.
- **Secrets:** Only `DISCORD_TOKEN` — set via `fly secrets set DISCORD_TOKEN=...`, never committed.
- **Local dev:** Copy `env.example` → `.env`, run `npm run dev` (or `npm run build && npm start`). SQLite DB writes to `maptap.db` in the project root (covered by `.gitignore`).

---

## Configuration

```ts
// src/config.ts

export const TIMEZONE = "America/Denver";
export const SUMMARY_HOUR = 7;
export const SUMMARY_MINUTE = 0;

export const EMBED_COLOR = 0x2ecc71;
export const MAPTAP_URL = "https://www.maptap.gg";

export const ROUND_WEIGHTS = [1, 1, 2, 3, 3] as const;
export const ROUND_MAX_WEIGHTED = 1000;

export const FUMBLE_PROJECTED_THRESHOLD = 960;
export const SCORE_MILESTONES = [100_000, 250_000, 500_000, 1_000_000] as const;
export const PERFECT_ROUND_MILESTONES = [100, 200, 300, 500] as const;

export const WEEK_DAYS = 7;
export const WEEK_DROPS = 2;
export const MONTH_DROPS = 8;

export const HANDICAP_WINDOW_DAYS = 30;
export const MIN_HANDICAP_GAMES = 5;

export const TEAMS = { ... };
export const TEAM_DAILY_WEIGHTS = {
  dailyAvgWin: 500, dailyTop3: [400, 200, 100],
  perfectRound: 100, score950: 200, score1000: 500,
  dailyBungus: -150, fumble: -200,
};
export const TEAM_WEEKLY_WEIGHTS = {
  teamAvg: 2500, highGame: 1500, clutchR5: 1000,
  weeklyBungus: -500, lostBud: -300,
};
```

**Environment variables:**
```
DISCORD_TOKEN   # Discord bot token — required, loaded from .env locally, Fly secret in production
DB_PATH         # SQLite file path — defaults to "maptap.db"; overridden to "/app/data/maptap.db" via fly.toml
```

---

## Platform Rules

- **`fly ssh console` is broken** (returns 502). Use `fly machine exec <machine-id> "node -e \"...\""` to run one-off DB queries or fixes against the live database.
- **Fly.io machine ID** is needed for `fly machine exec`. Get it with `fly machine list`.
- **Slash command sync** happens on `ClientReady` via `client.application.commands.set(...)` (and dynamically at the Team Battle launch time).
- **Message Content Intent** and **Server Members Intent** must be enabled in the Discord Developer Portal (Bot tab → Privileged Gateway Intents).
- **WAL mode** is enabled on the SQLite DB. Do not open the DB file with tools that don't support WAL — they may see stale data or corrupt the journal.
- **Persistent volume** survives redeploys and restarts but is tied to a single Fly region. Do not change `primary_region` without also migrating the volume.

---

## Data Shapes

**`ParsedScore` (from `src/parser.ts`):**
```ts
export interface ParsedScore {
  gameDate: string;      // "YYYY-MM-DD" — always authoritative from the paste text
  roundScores: number[]; // [r1, r2, r3, r4, r5], each 0–100
  finalScore: number;    // weighted sum; max 1000
}
```

**Score row (from `getScoresForDate` etc.):**
```ts
{
  id: number,
  player_id: number,
  game_date: string,      // "YYYY-MM-DD"
  round_scores: string,   // JSON — always call JSON.parse() before use
  final_score: number,
  is_legacy: number,      // 1 = seeded best-score only, excluded from daily/weekly/monthly
  posted_at: string,
  discord_id: string,     // joined from players table
  username: string,       // joined from players table
}
```

**`bot_config` table keys:**
```
"score_channel_id"        # Discord channel ID (string) where scores are watched and summaries post
"last_top3"               # JSON: [{"username": str, "best_score": int}, ...] — last announced all-time top 3
"current_bungus_id"       # Discord ID (string) of the current Bungus Jones nickname holder
"maxg_cheat_alert_fired"  # "1" once MaxG's one-time >930 cheat callout has triggered
```

---

## Project Docs

| File | Role |
|---|---|
| `CLAUDE.md` | Collaboration rules, coding style, config, data shapes — update when any of these change |
| `ARCHITECTURE.md` | Factual description of how the system works right now — update when behavior changes |
| `TODO.md` | Bugs, planned features, and ideas — check items off as they are completed |
