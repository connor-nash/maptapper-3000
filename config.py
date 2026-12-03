import pytz
from datetime import datetime, time

TIMEZONE = pytz.timezone("America/Denver")  # Mountain Time
SUMMARY_HOUR = 7
SUMMARY_MINUTE = 0


def mt_now() -> datetime:
    return datetime.now(TIMEZONE)


def mt_today():
    return mt_now().date()


TEAM_BATTLE_LAUNCH = TIMEZONE.localize(datetime(2026, 11, 30, 7, 0))

EMBED_COLOR = 0x2ECC71  # Green

MAPTAP_URL = "https://www.maptap.gg"

# Round weights: rounds 1-5
ROUND_WEIGHTS = [1, 1, 2, 3, 3]
ROUND_MAX_WEIGHTED = sum(w * 100 for w in ROUND_WEIGHTS)  # 1000

# Fumble threshold: if the projected score (replacing worst round with avg of others) >= this,
# it's a Fumble
FUMBLE_PROJECTED_THRESHOLD = 960

# Milestone thresholds (cumulative total score)
SCORE_MILESTONES = [100_000, 250_000, 500_000, 1_000_000]

# Milestone thresholds (cumulative perfect rounds, i.e. round score == 100)
PERFECT_ROUND_MILESTONES = [100, 200, 300, 500]

# Number of daily slots per week (Mon-Sun)
WEEK_DAYS = 7
# Number of scores to drop each week
WEEK_DROPS = 2

# Number of lowest scores to drop each month (fixed regardless of month length)
MONTH_DROPS = 8

# Handicap rolling window in days
HANDICAP_WINDOW_DAYS = 30

# Minimum games played before a player appears in the handicap leaderboard
MIN_HANDICAP_GAMES = 5

TEAMS = {
    "magma": {
        "name": "Team Magma",
        "short": "Magma",
        "emoji": "🌋",
        "color": 0xE74C3C,
        "role_name": "🌋 Team Magma",
    },
    "ocean": {
        "name": "Team Ocean",
        "short": "Ocean",
        "emoji": "🌊",
        "color": 0x3498DB,
        "role_name": "🌊 Team Ocean",
    },
}

TEAM_DAILY_WEIGHTS = {
    "daily_avg_win": 500,
    "daily_top3": [400, 200, 100],
    "perfect_round": 100,
    "score_950": 200,
    "score_1000": 500,
    "daily_bungus": -150,
    "fumble": -200,
}

TEAM_WEEKLY_WEIGHTS = {
    "team_avg": 2500,
    "high_game": 1500,
    "clutch_r5": 1000,
    "weekly_bungus": -500,
    "lost_bud": -300,
}

MAXG_DISCORD_ID = "1560362751275171884"
CHEAT_ALERT_THRESHOLD = 930
