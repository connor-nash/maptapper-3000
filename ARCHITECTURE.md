# MapTapper 3000 — Architecture

## Overview

A single-process TypeScript Discord bot and embedded HTTP web server built with `discord.js` v14 and Node.js 24 (`node:sqlite`, `node:http`). One SQLite database on a persistent Fly.io volume (`/app/data/maptap.db`). The HTTP server serves the compiled mobile-first React Companion Web App (`dist/public/`) and passcode-protected JSON API endpoints directly from the shared WAL-mode SQLite connection. Game dates are always taken from the paste text — never derived from the server clock or any timezone. Mountain Time (`mtNow()` / `mtToday()` in `src/config.ts`) is used only for scheduled summary timing and rolling average windows.

## Migration & Runtime Status

- Production (`main` on Fly.io `maptapper-3000`) runs the TypeScript `discord.js` v14 + Node 24 (`node:sqlite`, `node:http`) bot and embedded Companion Scoreboard Web App directly against `/app/data/maptap.db`, sharing identical `summaries_posted` `(summary_type, period)` keys (`daily`, `weekly`, `team_results`, `team_draft`, `team_rules`/`initial`, `monthly`) and `bot_config` keys (`last_top3`, `current_bungus_id`, `maxg_cheat_alert_fired`) for zero-spam continuity across deploys.

---

## Startup Sequence

1. `src/bot.ts` loads environment variables (`dotenv/config` locally, Fly secrets in prod).
2. Before logging into Discord:
   - `db.initDb()` creates tables (`WAL` mode, foreign keys on) and runs any pending additive migrations (`is_legacy`, `round_emojis` columns on `scores`).
   - `seedLegacyScores()` inserts the three pre-bot best scores if no legacy rows exist yet.
   - `runFourBangerBackfill()` (once, guarded by `bot_config.four_banger_backfill_done`) silently awards `four_banger` for every past game with four or more 100s and removes that game's `turkey`.
   - `getWebAccessKey()` reads `WEB_ACCESS_KEY` or initializes/loads `bot_config.web_access_key`.
   - `startWebServer(PORT)` binds the embedded HTTP server on `0.0.0.0:PORT` (`8080` on Fly.io via `fly.toml`, `3000` locally).
3. On `ClientReady`:
   - Slash commands are synced via `client.application.commands.set(buildSlashCommands(teams.isTeamBattleActive()))`.
   - `scheduler.startupCatchup()` runs any pending summaries if at or after `07:00` MT, then runs `checkShakeupCatchup()`.
   - `scheduler.start()` starts the 60-second tick interval.

---

## Score Paste Flow

When a user pastes a MapTap share into the configured channel:

1. **`src/handlers/listener.ts` — `handleMessage`**
   - Ignores bots, DMs, and messages outside the configured score channel (channel ID stored in `bot_config`).
   - `looksLikeMaptap(content)` — quick case-insensitive check for `"maptap.gg"`.
   - `parseMaptapShare(content)` — full regex parse (`src/parser.ts`). On failure, reacts `❌`.

2. **`src/parser.ts` — `parseMaptapShare`**
   - Regex matches header (`www.maptap.gg` or `<https://maptap.gg>` Month Day), five round scores along with each round's verbatim emoji/flag token (`roundEmojis`), and `Final score: N`.
   - Validates `0 <= r <= 100` and weighted sum (`[1, 1, 2, 3, 3]`) matches `finalScore`.
   - Resolves the year via `closestDate(month, day, mtToday())`, handling New Year rollovers and Feb 29.

3. **Back in `handleMessage`:**
   - `db.upsertPlayer(discordId, displayName)` creates/updates the player row.
   - Snapshots current all-time top 3 (`preRows`) and bottom 3 personal-worst (`preLowRows`).
   - `db.insertScore(...)` inserts with `UNIQUE(player_id, game_date)`, storing `round_scores` and `round_emojis` JSON. Duplicate pastes backfill missing `round_emojis` via `db.updateScoreEmojisIfMissing(...)`, react `✅`, and exit.
   - Reacts `✅`.
   - `teams.assignLatecomer(gameYear, gameWeek, playerId)` — if teams exist for that game's ISO week and the player wasn't drafted, assigns them to the smaller team (tiebreaker: lower pre-week `draft_avg`), reacts with the team emoji (`🌋`/`🌊`), announces it in the channel, and assigns their hoisted Discord team role if the score is for the current week.
   - Compares new all-time top 3 against `preRows`; posts `shakeupEmbed` and updates `bot_config.last_top3` on change.
   - Compares new all-time bottom 3 against `preLowRows`; posts `shameBoardEmbed` on change.
   - `ach.checkImmediateAchievements(...)` checks `perfect_score`, `turkey` (exactly three 100s), `four_banger` (four or more 100s, replaces Turkey), `score_milestone`, `perfect_round_milestone`, `sixty_nine`, `fumble`, `deja_vu` and posts an embed for each.
   - `ach.checkSexiestCrown(false)`: if a different player now holds the **Sexiest Player Alive** crown (most individual 69 rounds all time; tiebreak = who reached that count first), posts `sexiestCrownEmbed` and stores `bot_config.sexiest_player_id`. It never makes the very first crowning (stored id unset) — that is left to the 7 AM scheduler.
   - One-time prank check: if `message.author.id === MAXG_DISCORD_ID`, `finalScore > CHEAT_ALERT_THRESHOLD` (930), and `bot_config.maxg_cheat_alert_fired` is unset, marks it fired, reacts `🚨`, and posts `embeds.cheatDetectedEmbed()`.

---

## Slash Command Flow

All slash commands in `src/commands/index.ts` call `deferReply()` before DB/Discord work and `editReply()` to respond with compact teaser summaries and `ButtonStyle.Link` deep-link buttons carrying `?k=<web_access_key>`.

- **`/leaderboard [view]`**:
  - `alltime` (default), `daily`, `weekly`, `monthly`, `handicap` → Top-5 teaser embeds + deep-link button to `/alltime`, `/daily/:date`, `/weekly/:week`, `/monthly/:month`, or `/handicap/:date`.
  - `teams` (available once `teams.isTeamBattleActive()`) → `embeds.teamBattleTeaserEmbed` + button to `/teams/:week`.
- **`/teamrules`** (synced once `teams.isTeamBattleActive()`): replies ephemerally with `embeds.teamRulesEmbed()` + link button to `/teams?tab=rules`.
- **`/mystats` / `/stats @user`** (`src/streak.ts`): posts `playerStatsTeaserEmbed` (Best, 30d/All Avg, Games, Streak, Team Record, Perfect Rds, Turkeys, Badge count) + link button to `/player/:discordId`.
- **`/achievements`**: posts `achievementsTeaserEmbed` (top 5 badge types + overflow count) + link button to `/player/:discordId`.
- **`/admin`**: Administrator-gated ephemeral subcommands `set-channel`, `reset`, `status` (includes an ephemeral `🗺️ Open Companion Web App` deep-link button to `/daily`), `link-player`, `recover-scores` (which also backfills missing `round_emojis` on existing scores found in channel history).

---

## Scheduled Summary Flow

`src/handlers/scheduler.ts` checks every 60 seconds; at or after `07:00` MT it runs `postPendingSummaries()`. `startupCatchup()` also runs `postPendingSummaries()` on boot when the current MT time is at or after `07:00` MT.

- **Daily** — posts a single combined `dailyMorningTeaserEmbed` showing yesterday's Top 3 podium, player count & group average, `twinsies` (if triggered), and a brief `Week N Team Battle` scoreline + yesterday's result when active, paired with deep-link buttons (`🗺️ Open Full Recap` and `⚔️ Week N Team Battle`). Right after, `checkSexiestCrown(true)` posts the Sexiest Player Alive announcement the first time and whenever the crown has changed hands.
- **Weekly** — targets the most recently completed ISO week. Posts `weeklyTeaserEmbed` (Top 3 Drop-2 averages, `💩 Bungus Jones` callout, `lost_bud`) + button to `/weekly/:week`, and crowns `Bungus Jones` in Discord nicknames (`handleMemberUpdate` reverts escape attempts).
- **Team Results (`team_results`)** — gated behind `teams.isTeamBattleActive()`. Posts `teamBattleTeaserEmbed(..., true)` + button to `/teams/:week`, saves `weekly_team_results`, and awards `team_champion` achievements.
- **Team Draft (`team_draft`)** — gated behind `teams.isTeamBattleActive()`. Syncs `/teamrules` and `/leaderboard` `teams` view on launch, snake-drafts eligible players (≥1 game in completed week) into `🌋 Team Magma` and `🌊 Team Ocean`, posts `teamDraftTeaserEmbed` + button to `/teams/:week?tab=draft` (plus `teamRulesEmbed` once via `team_rules` / `initial`), and syncs hoisted colored Discord roles.
- **Monthly** — targets the most recently completed calendar month. Posts `monthlyTeaserEmbed` (Top 3 Drop-8 averages + `most_improved`, `get_a_life`, `mia`) + button to `/monthly/:month`.

---

## Companion Web App & Embedded HTTP Server

- **HTTP Server (`src/web/server.ts`) & Deep-Link Auth (`src/web/links.ts`)**:
  - `GET /api/health` is public (`200 { ok: true }`) for Fly.io `[http_service]` health checks (`auto_stop_machines = 'off'`, `min_machines_running = 1`).
  - All other `/api/*` endpoints require `verifyWebAccessKey` via `X-MapTap-Key` header or `?k=` query param (`401` otherwise): `/api/meta`, `/api/daily`, `/api/weekly`, `/api/monthly`, `/api/alltime`, `/api/handicap`, `/api/teams`, `/api/players`, `/api/players/:discordId`.
  - Non-`/api/*` requests serve static files from `dist/public/` or fall back to `dist/public/index.html` for SPA deep links.
- **Frontend (`web/` → `dist/public/`)**:
  - React 19 + Vite + Tailwind CSS + Motion (`motion/react`) + self-hosted `@fontsource-variable` fonts (zero external CDNs, iframe-safe `100dvh` layout, and a clean `ViewerAuthMode` hook ready for future Verified Discord Activity SDK cutover).
  - Individual boards & player profiles use the **Nautical Explorer Sea Chart** theme (Candlelit Dark Vellum canvas, swinging mariner's compass rose, cartouches, tall ships, and Kraken accents) with exact stored `roundEmojis`. Player profiles include an interactive `Heatmap | Bars` **Score History** visualization (`ScoreHistoryCard` + reusable `MiniHeatmapStrip`) sharing a 50-point cool-to-hot thermal scale (`<500` to `950–1000`), interactive tap/hover tooltips, and per-game Mon–Sun Drop-2 `countedInWeekly` flags from `/api/players/:discordId`.
  - Team Battles use the **Medieval Elemental Magma vs. Ocean** theme with dynamic roster sizes (`N vs M`) and full per-player daily point attribution (`team_avg_bonus + sum(net_points) === team.total`).
- **Standalone UI Preview (`src/web/preview.ts` / `npm run preview:ui`)**:
  - Seeds an isolated `preview.db` with multi-week sample data (`8 vs 7` dynamic rosters, exact emojis/flags, Fumbles, Twinsies, Bungus Jones) and serves the web app on `PORT` (`3000`) with `WEB_ACCESS_KEY=preview` without needing a Discord token.

---

## Database Schema

Exact parity with the SQLite schema on `/app/data/maptap.db` (plus additive `round_emojis` column):

- `players (id, discord_id, username, created_at)`
- `scores (id, player_id, game_date, round_scores, round_emojis, final_score, is_legacy, posted_at, UNIQUE(player_id, game_date))`
- `achievements (id, player_id, achievement_type, period, metadata, created_at)`
- `summaries_posted (summary_type, period, posted_at, PRIMARY KEY (summary_type, period))`
- `bot_config (key, value)`
- `weekly_teams (iso_year, iso_week, player_id, team_key, draft_rank, draft_avg, joined_midweek, created_at, PRIMARY KEY (iso_year, iso_week, player_id))`
- `weekly_team_results (iso_year, iso_week, winner_team, magma_points, ocean_points, tiebreaker_used, created_at, PRIMARY KEY (iso_year, iso_week))`

---

## External Dependencies

| Dependency | Purpose |
|---|---|
| Discord API (gateway & REST) | Receives messages, guild member updates, and slash command interactions |
| `discord.js` v14 | Discord client, builders, link buttons, permissions |
| `node:sqlite` & `node:http` (Node.js 24 built-ins) | Synchronous WAL-mode SQLite driver and embedded HTTP server |
| React 19, Vite, Tailwind CSS, Motion, Lucide, `@fontsource-variable` | Build-time compiled static mobile web UI (`dist/public/`) |
| `dotenv` | Loads `.env` for local development |
| Fly.io | Hosting platform; persistent volume, `[http_service]` HTTPS routing, secret storage |
| GitHub Actions | Triggers `flyctl deploy` on push to `main` |
