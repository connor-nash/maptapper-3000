# MapTapper 3000 — Architecture

## Overview

A single-process TypeScript Discord bot built with `discord.js` v14 on Node.js 24 (`node:sqlite`). One SQLite database on a persistent Fly.io volume (`/app/data/maptap.db`). No web server yet, no message queue, no external APIs beyond Discord. Game dates are always taken from the paste text — never derived from the server clock or any timezone. Mountain Time (`mtNow()` / `mtToday()` in `src/config.ts`) is used only for scheduled summary timing and rolling average windows.

## Migration & Runtime Status

- `ts-migration` is the active TypeScript codebase: 100% schema-compatible with live `/app/data/maptap.db`, including identical `summaries_posted` `(summary_type, period)` keys (`daily`, `weekly`, `team_results`, `team_draft`, `team_rules`/`initial`, `monthly`) and `bot_config` keys (`last_top3`, `current_bungus_id`, `maxg_cheat_alert_fired`) so cutover is silent with zero duplicate catch-up spam.
- Production (`main` on Fly.io `maptapper-3000`) continues running the Python bot untouched while the Companion Scoreboard & Survey Web App phase is built onto `ts-migration`.

---

## Startup Sequence

1. `src/bot.ts` loads environment variables (`dotenv/config` locally, Fly secrets in prod).
2. Before logging into Discord:
   - `db.initDb()` creates tables (`WAL` mode, foreign keys on) and runs any pending migrations (`is_legacy` column).
   - `seedLegacyScores()` inserts the three pre-bot best scores if no legacy rows exist yet.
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
   - Regex matches header (`www.maptap.gg Month Day`), five round scores with trailing emoji, and `Final score: N`.
   - Validates `0 <= r <= 100` and weighted sum (`[1, 1, 2, 3, 3]`) matches `finalScore`.
   - Resolves the year via `closestDate(month, day, mtToday())`, handling New Year rollovers and Feb 29.

3. **Back in `handleMessage`:**
   - `db.upsertPlayer(discordId, displayName)` creates/updates the player row.
   - Snapshots current all-time top 3 (`preRows`) and bottom 3 personal-worst (`preLowRows`).
   - `db.insertScore(...)` inserts with `UNIQUE(player_id, game_date)`. Duplicate reacts `✅` and exits.
   - Reacts `✅`.
   - `teams.assignLatecomer(gameYear, gameWeek, playerId)` — if teams exist for that game's ISO week and the player wasn't drafted, assigns them to the smaller team (tiebreaker: lower pre-week `draft_avg`), reacts with the team emoji (`🌋`/`🌊`), announces it in the channel, and assigns their hoisted Discord team role if the score is for the current week.
   - Compares new all-time top 3 against `preRows`; posts `shakeupEmbed` and updates `bot_config.last_top3` on change.
   - Compares new all-time bottom 3 against `preLowRows`; posts `shameBoardEmbed` on change.
   - `ach.checkImmediateAchievements(...)` checks `perfect_score`, `turkey`, `score_milestone`, `perfect_round_milestone`, `sixty_nine`, `fumble`, `deja_vu` and posts an embed for each.
   - One-time prank check: if `message.author.id === MAXG_DISCORD_ID`, `finalScore > CHEAT_ALERT_THRESHOLD` (930), and `bot_config.maxg_cheat_alert_fired` is unset, marks it fired, reacts `🚨`, and posts `embeds.cheatDetectedEmbed()`.

---

## Slash Command Flow

All slash commands in `src/commands/index.ts` call `deferReply()` before DB/Discord work and `editReply()` to respond.

- **`/leaderboard [view]`**:
  - `alltime` (default) → `db.getAllTimeLeaderboard()` → `embeds.allTimeLeaderboardEmbed` (top 15 + overflow count).
  - `daily` → `db.getScoresForDate(mtToday())` + `db.getTeamMapForDate(mtToday())` → `embeds.dailyLeaderboardEmbed`.
  - `weekly` → `db.computeWeeklyScores` + `db.getWeeklyBungus` + `db.getScoresForWeek` + `db.getTeamMapForWeek` → `embeds.weeklyLeaderboardEmbed`.
  - `monthly` → `db.computeMonthlyScores` + `db.getScoresForMonth` → `embeds.monthlyLeaderboardEmbed`.
  - `teams` (available once `teams.isTeamBattleActive()`) → `teams.computeTeamBattle(isoYear, isoWeek, false)` → `embeds.teamBattleEmbed`.
  - `handicap` → `buildHandicapEntries(mtToday())`: computes `groupAvg` strictly across qualifying players (≥5 games, 30-day rolling avg) who posted today, then ranks by `todayScore + (groupAvg - personalAvg)`.
- **`/teamrules`** (synced once `teams.isTeamBattleActive()`): replies ephemerally with `embeds.teamRulesEmbed()`.
- **`/mystats` / `/stats @user`** (`src/streak.ts`): displays games played, total, personal best, averages, streak, turkeys, perfect scores/rounds, fumbles, 69s, and (once launched) completed Team Battle W–L–T record.
- **`/achievements`**: groups `achievements` rows by normalized type and renders counts.
- **`/admin`**: Administrator-gated subcommands `set-channel`, `reset` (clears tables plus `last_top3` and `current_bungus_id`, preserving `score_channel_id`), `status`, `link-player`, `recover-scores`.

---

## Scheduled Summary Flow

`src/handlers/scheduler.ts` checks every 60 seconds; at or after `07:00` MT it runs `postPendingSummaries()`. `startupCatchup()` also runs `postPendingSummaries()` on boot when the current MT time is at or after `07:00` MT.

- **Daily** — posts yesterday's summary (`dailyLeaderboardEmbed` + `twinsies` + team badges), followed by a separate `dailyTeamBattleEmbed` showing yesterday's play-by-play points breakdown, running daily total, and `(Current Standings)` preview of weekly bonuses (not added to points until week's end) when teams exist for that week.
- **Weekly** — targets the most recently completed ISO week. Posts `weeklyLeaderboardEmbed`, `lost_bud` achievement, and crowns `Bungus Jones` for the week's worst single score (storing `current_bungus_id` before un-nicknaming the previous holder; `handleMemberUpdate` reverts escape attempts).
- **Team Results (`team_results`)** — gated behind `teams.isTeamBattleActive()`. If teams existed for the completed week, posts `teamBattleEmbed(..., true)` (finalizing weekly bonuses into total points), saves `weekly_team_results`, and awards `team_champion` achievements to winning teammates.
- **Team Draft (`team_draft`)** — gated behind `teams.isTeamBattleActive()`. Syncs `/teamrules` and `/leaderboard` `teams` view on launch, snake-drafts eligible players (≥1 game in completed week) into `🌋 Team Magma` and `🌊 Team Ocean`, posts `teamDraftEmbed` (plus `teamRulesEmbed` once via `team_rules` / `initial`), and syncs hoisted colored Discord roles.
- **Monthly** — targets the most recently completed calendar month. Posts `monthlyLeaderboardEmbed` plus `most_improved`, `get_a_life`, and `mia` (excluding `get_a_life` players from `mia`).

---

## Database Schema

Exact parity with the SQLite schema on `/app/data/maptap.db`:

- `players (id, discord_id, username, created_at)`
- `scores (id, player_id, game_date, round_scores, final_score, is_legacy, posted_at, UNIQUE(player_id, game_date))`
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
| `discord.js` v14 | Discord client, builders, permissions |
| `node:sqlite` (Node.js 24 built-in) | Synchronous SQLite driver with WAL mode |
| `dotenv` | Loads `.env` for local development |
| Fly.io | Hosting platform; provides persistent volume and secret storage |
| GitHub Actions | Triggers `flyctl deploy` on push to `main` |
