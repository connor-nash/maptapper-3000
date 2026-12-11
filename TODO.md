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

- [ ] **Embedded HTTP server & JSON API** — add an HTTP server in the Node.js process serving the companion web app and JSON endpoints directly from the shared SQLite DB (`DB_PATH`), and configure HTTP service routing in `fly.toml`.

- [ ] **Mobile-first interactive Scoreboard & Recap Web App** — build animated phone-first web views for Daily, Weekly, Monthly, All-Time, Handicap, personal Stats, Monday Team Draft, and Team Battles (Topographic Explorer Map theme for individual views; Medieval Magma-vs-Ocean clash theme with full 10v10 per-player daily point attribution for Team Battles; standard MapTap terminology).

- [ ] **In-app multi-question Feedback & Suggestions Survey** — add SQLite tables and an interactive multi-question survey flow inside the companion web app.

- [ ] **Truncated Discord recap teasers + Web App links** — condense scheduled 7 AM Discord posts (`src/handlers/scheduler.ts` / `src/embeds.ts`) and `/leaderboard` replies (`src/commands/index.ts`) into compact teaser summaries with direct links/buttons to the full Score Recap Web App.
