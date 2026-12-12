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

- [x] **Interactive Player Score History (Heatmap / Bar Chart toggle)** — added `ScoreHistoryCard` and reusable `MiniHeatmapStrip` (`web/src/components/ScoreHistory.tsx`) on player profiles with a shared 50-point cool-to-hot thermal ramp (`<500` through `950–1000`), 16-week scrollable Mon–Sun grid, `14d | 30d | All` bar chart (`500–1000` scale), tap/hover tooltips, and `/api/players/:discordId` weekly Drop-2 `countedInWeekly` flags.

- [ ] **In-app multi-question Feedback & Suggestions Survey** — add SQLite tables and an interactive multi-question survey flow inside the companion web app.

- [x] **Truncated Discord recap teasers + Web App links** — condensed 7 AM scheduled summaries (`src/handlers/scheduler.ts` / `src/embeds.ts`) and `/leaderboard`, `/mystats`, `/stats`, `/achievements`, `/admin status` replies (`src/commands/index.ts`) into compact teaser embeds/ephemeral links with `ButtonStyle.Link` passcode deep-links into the web app.

## Planned Features & Ideas

- [ ] **Dynamic Playstyle Archetypes** — compute rolling 30-day player archetype badges automatically and display the active badge on Player Profiles and Draft Scouting Cards (*The Metronome*: lowest standard deviation / most consistent band; *Boom or Bust*: highest variance between big games and tanks; *The Closer*: statistically higher Fri–Sun team-battle average; *The Ghost*: high average with frequent missed days; *The Anchor*: reliably holds the team floor without extremes).

- [ ] **Weekly Captain's Draft** — async-first snake draft inside the Companion Web App / Discord Activity:
  - Captain picks trigger a Discord bot ping with a direct link into the draft for the next captain, plus live WebSocket sync when both captains are online simultaneously.
  - Draft scouting cards display each player's last-7-day average, 5-day `MiniHeatmapStrip`, and active Playstyle Archetype badge.
  - Bot auto-posts final drafted rosters to Discord on completion with a dedicated snarky shoutout for *Mr. Irrelevant* (last pick).

- [ ] **Limited H2H Challenges ("Team Duels")** — allow captains to lock in up to **one 1v1 Duel per weekly team battle** (post-draft or mid-week for a chosen day) for a modest flat team bonus, with a pinned Duel Spotlight card at the top of the Team Battle tab showing live `Pending / Submitted` status for both competitors.

- [ ] **Score-Gated Daily MapTap Trivia (AI-Powered)** — daily 5-question trivia challenge unlocked strictly per-player after posting that puzzle date's MapTap score:
  - Gate trivia behind `hasScoreForDate(playerId, puzzleDate)` keyed to puzzle date (never server UTC), and attach an ephemeral/DM unlock button when the bot parses a user's daily paste.
  - Add private admin `/set-locations` command accepting the day's 5 MapTap locations and calling an LLM API with a strict JSON schema to generate 5 escalating multiple-choice questions (4 options, 1 correct answer, 1-sentence "why" reveal): 3 location-specific (food, weird facts, culture, this day in history, "Two Truths and a Lie") + 2 unambiguous "Across the 5" showdowns (furthest north/south, elevation, population, non-capital, Odd One Out).
  - Include a 15–20s countdown timer per question, separate Trivia accuracy/streaks/badges on Player Profiles (keeping MapTap averages clean), optional light Team Battle tiebreaker/bonus if 75%+ of a team answers correctly, spoiler-free `🟩🟩🟥🟩🟩` share grid, and a nightly trivia recap post once the day closes.
