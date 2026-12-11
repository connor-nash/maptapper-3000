# MapTapper 3000 — Setup Guide

## Step 1: Create the Discord Application

1. Go to https://discord.com/developers/applications
2. Click **New Application** → name it "MapTapper 3000"
3. Go to the **Bot** tab on the left
4. Click **Add Bot** → confirm
5. Under **Privileged Gateway Intents**, enable both:
   - ✅ **Message Content Intent** (required to read score pastes)
   - ✅ **Server Members Intent** (required for Bungus nickname locking and Team Battle role sync)
6. *(Optional — private test bots only)* If you toggle **Public Bot** OFF, first set **Installation → Install Link** to **`None`**, otherwise Discord will reject saving **Bot** changes.
7. Click **Save Changes**
8. Click **Reset Token** → copy and save the token — you'll need this (treat it like a password)

## Step 2: Invite the Bot to Your Server

1. Go to the **OAuth2 → URL Generator** tab
2. Under **Scopes**, check:
   - ✅ `bot`
   - ✅ `applications.commands`
3. Under **Bot Permissions**, check:
   - ✅ View Channels
   - ✅ Send Messages
   - ✅ Embed Links
   - ✅ Attach Files
   - ✅ Add Reactions
   - ✅ Read Message History
   - ✅ Manage Roles
   - ✅ Manage Nicknames
4. Copy the generated URL at the bottom and open it in your browser
5. Select your server and authorize

> **Local Testing Tip:** Never reuse your live Fly.io `DISCORD_TOKEN` locally. Create a separate **`MapTapper Dev`** application + private 1-person test Discord server so testing never collides with production.

## Step 3: Install Node.js (if needed)

You need **Node.js 24+** (for built-in `node:sqlite`). Check: `node --version`

## Step 4: Set Up the Bot Locally

```bash
# Navigate to the project folder
cd /path/to/MapTap_Tracker

# Install dependencies
npm install

# Create your .env file
cp env.example .env
# Open .env and paste your test bot token:
# DISCORD_TOKEN=your_test_token_here
```

## Step 5: Run the Bot (or Standalone UI Preview)

```bash
# Build frontend + bot, then start Discord bot + embedded web server
npm run build
npm run dev
```

You should see:
```
Companion web server listening on port 3000 (http://localhost:3000)
MapTapper 3000 online as MapTapper Dev#XXXX (...)
Synced slash commands.
```
*(You only need `npm run dev` running while actively testing in your test server; press `Ctrl + C` when finished. To preview and test the Companion Web App without a Discord bot token, run `npm run preview:ui` instead.)*

## Step 6: Configure the Score Channel in Discord

In your Discord server, run this slash command (you need Administrator):
```
/admin set-channel #your-maptap-channel
```

Done! Now when anyone pastes a MapTap share into that channel, the bot will parse it and track their score.

## Step 7: Seed Starting Legacy High Scores (Optional)

Pre-bot personal bests are seeded automatically on first boot in `src/bot.ts`, or via `db.seedScore(discordId, username, finalScore)` in `src/database.ts`:

```ts
import * as db from "./src/database.js";

db.initDb();
db.seedScore("seed:PlayerOne", "PlayerOne", 990);
db.seedScore("seed:PlayerTwo", "PlayerTwo", 984);
```

To get a player's Discord ID: right-click their name in Discord → Copy User ID
(You may need to enable Developer Mode: User Settings → Advanced → Developer Mode)

---

## Deploying to Fly.io (Free, Always-On)

### Prerequisites
- Create a free account at https://fly.io
- Install the Fly CLI: https://fly.io/docs/hands-on/install-flyctl/

```bash
# Log in
fly auth login

# From the project directory — first-time setup
fly launch --no-deploy
# When prompted for app name, enter: maptapper-3000
# Choose region: Denver (den) — closest to Mountain Time
# Say NO to Postgres, Redis, etc.

# Create a persistent volume for the SQLite database (1 GB, free)
fly volumes create maptap_data --size 1 --region den

# Add your bot token as a secret (never commit this to git)
fly secrets set DISCORD_TOKEN=your_token_here

# Deploy
fly deploy

# Check logs
fly logs
```

### Updating the Bot

```bash
# After making changes:
fly deploy
```

### Checking Status

```bash
fly status
fly logs
```

---

## Slash Commands Reference

| Command | Description |
|---|---|
| `/leaderboard` | Daily / weekly / monthly / all-time / ♿ handicap |
| `/mystats` | Your personal stats and fun facts |
| `/stats @user` | Look up another player |
| `/achievements` | Your trophy case |
| `/admin set-channel #channel` | Set the score listening channel (admin only) |
| `/admin status` | Check bot configuration (admin only) |
| `/admin reset confirm:yes` | Wipe all data (admin only, irreversible) |

---

## How Scoring Works

- **Daily**: raw final score from your share paste
- **Weekly** (Mon–Sun): 7 slots per week; missed days = 0; drop the 2 lowest; sum the remaining 5
- **Monthly**: sum of all daily scores for the month
- **♿ Handicap**: your score adjusted for your 30-day rolling average vs. the group average

## Achievements

| Achievement | When |
|---|---|
| 🎯 **Perfect Score** | Score 1000 — announced immediately |
| 🦃 **The Turkey** | Three 100s in one game — immediately |
| 🏆 **Score Milestones** | 100k / 250k / 500k cumulative points — immediately |
| 💯 **Perfect Round Milestones** | 100 / 200 / 300 / 500 total perfect rounds — immediately |
| 🫗 **Fumble** | One terrible round killed what would've been 960+ — daily summary |
| 👯 **Twinsies** | Exact same score as another player — daily summary |
| 🗺️ **I Think Yer Fuckin' Lost Bud** | Worst single round of the week — weekly summary |
| 📈 **Most Improved** | Biggest avg improvement vs. prior month — monthly summary |
| 🤪 **Get a Life** | Played every day of the calendar month — monthly summary |
| 🫧 **MIA** | Fewest games played that month — monthly summary |
