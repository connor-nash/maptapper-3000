# MapTapper 3000 — TODO

## Bugs

- [x] **MIA and Get a Life fire for the same player** — fixed in `src/achievements.ts`: `checkMonthlyAchievements` excludes `get_a_life` players (`games_played === daysInMonth`) from the MIA check.

- [x] **Legacy scores count toward cumulative score milestones** — fixed in `src/database.ts`: `getPlayerCumulativeScore` filters `AND is_legacy = 0`.

- [x] **`_INITIAL_TOP3` in `scheduler.py` uses old seed usernames** — fixed in `src/handlers/scheduler.ts`: removed hardcoded fallback; `checkShakeupCatchup` initializes missing `last_top3` from `getAllTimeLeaderboard()` without firing a bogus shakeup.

- [x] **`/admin reset` leaves `last_top3` stale** — fixed in `src/database.ts`: `resetAllData()` deletes `last_top3` and `current_bungus_id` from `bot_config` while preserving `score_channel_id`.

- [x] **Handicap group average includes players who haven't posted today** — fixed in `src/commands/index.ts`: `buildHandicapEntries` computes `groupAvg` only from qualifying players who have posted today.

## Fragile / Cleanup

- [x] **`SETUP.md` Step 7 shows a stale `seed_score` API** — updated `SETUP.md` to Node 24 / TypeScript setup and the current `db.seedScore(discordId, username, finalScore)` signature.

- [x] **`seed.py` still references old legacy usernames** — removed `seed.py` during the TypeScript migration; legacy seeding lives only in `src/bot.ts`.

- [ ] **`get_all_time_leaderboard` includes players with zero real scores** — the `LEFT JOIN` without an `is_legacy = 0` filter means a player who only has a legacy seed row (and has never played live) appears in the all-time leaderboard with `best_score = legacy_score`. This is intentional for pre-bot scores, but worth confirming it won't produce odd results as more players join.

- [ ] **Fresh-DB / `/admin reset` summary catch-up guard** — pre-mark completed summary periods in `summaries_posted` on `/admin reset` and initial `/admin set-channel` (when `scores` is empty) so fresh setups don't auto-post empty historical recaps.

## Companion Scoreboard & Survey Web App

- [x] **Embedded HTTP server & JSON API** — added `src/web/server.ts` and `src/web/links.ts` inside the Node.js process serving `dist/web/` and passcode-protected `/api/*` endpoints directly from SQLite (`DB_PATH`), with always-on `[http_service]` routing on port 8080 in `fly.toml`.

- [x] **Mobile-first interactive Scoreboard & Recap Web App** — built phone-first React 19 + Vite + Tailwind + Motion views (`web/`) for Daily, Weekly, Monthly, All-Time (+ Shame Board), Handicap, Player Directory & Profiles, Monday Team Draft, and Team Battles (Nautical Explorer Sea Chart theme for individual/player views; Medieval Magma-vs-Ocean clash theme with dynamic roster per-player daily point attribution for Team Battles; authentic MapTap terminology; exact pasted `round_emojis`; self-hosted assets ready for future Verified Discord Activity cutover).

- [ ] **In-app multi-question Feedback & Suggestions Survey** — add SQLite tables and an interactive multi-question survey flow inside the companion web app.

- [x] **Truncated Discord recap teasers + Web App links** — condensed 7 AM scheduled summaries (`src/handlers/scheduler.ts` / `src/embeds.ts`) and `/leaderboard`, `/mystats`, `/stats`, `/achievements` replies (`src/commands/index.ts`) into compact teaser embeds with `ButtonStyle.Link` passcode deep-links into the web app.
