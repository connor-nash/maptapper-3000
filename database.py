import aiosqlite
import json
import os
from datetime import date, datetime, timedelta
from typing import Optional

DB_PATH = os.environ.get("DB_PATH", "maptap.db")


async def _fetchone(db: aiosqlite.Connection, sql: str, params: tuple = ()) -> Optional[aiosqlite.Row]:
    cursor = await db.execute(sql, params)
    return await cursor.fetchone()


async def init_db():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.executescript("""
            PRAGMA journal_mode=WAL;
            PRAGMA foreign_keys=ON;

            CREATE TABLE IF NOT EXISTS players (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                discord_id TEXT UNIQUE NOT NULL,
                username TEXT NOT NULL,
                created_at TEXT DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS scores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_id INTEGER NOT NULL REFERENCES players(id),
                game_date TEXT NOT NULL,
                round_scores TEXT NOT NULL,
                final_score INTEGER NOT NULL,
                is_legacy INTEGER NOT NULL DEFAULT 0,
                posted_at TEXT DEFAULT (datetime('now')),
                UNIQUE(player_id, game_date)
            );

            CREATE TABLE IF NOT EXISTS achievements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_id INTEGER NOT NULL REFERENCES players(id),
                achievement_type TEXT NOT NULL,
                period TEXT NOT NULL,
                metadata TEXT,
                created_at TEXT DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS summaries_posted (
                summary_type TEXT NOT NULL,
                period TEXT NOT NULL,
                posted_at TEXT DEFAULT (datetime('now')),
                PRIMARY KEY (summary_type, period)
            );

            CREATE TABLE IF NOT EXISTS bot_config (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS weekly_teams (
                iso_year INTEGER NOT NULL,
                iso_week INTEGER NOT NULL,
                player_id INTEGER NOT NULL REFERENCES players(id),
                team_key TEXT NOT NULL,
                draft_rank INTEGER,
                draft_avg REAL NOT NULL DEFAULT 0,
                joined_midweek INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT (datetime('now')),
                PRIMARY KEY (iso_year, iso_week, player_id)
            );

            CREATE TABLE IF NOT EXISTS weekly_team_results (
                iso_year INTEGER NOT NULL,
                iso_week INTEGER NOT NULL,
                winner_team TEXT,
                magma_points INTEGER NOT NULL,
                ocean_points INTEGER NOT NULL,
                tiebreaker_used INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT (datetime('now')),
                PRIMARY KEY (iso_year, iso_week)
            );
        """)
        await db.commit()
        # Migration: add is_legacy column if it doesn't exist yet
        try:
            await db.execute("ALTER TABLE scores ADD COLUMN is_legacy INTEGER NOT NULL DEFAULT 0")
            await db.commit()
        except Exception:
            pass  # Column already exists


# --- Player ---

async def upsert_player(discord_id: str, username: str) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute(
            "INSERT INTO players (discord_id, username) VALUES (?, ?) "
            "ON CONFLICT(discord_id) DO UPDATE SET username = excluded.username",
            (discord_id, username)
        )
        await db.commit()
        row = await _fetchone(db, "SELECT id FROM players WHERE discord_id = ?", (discord_id,))
        return row["id"]


async def get_player_by_discord_id(discord_id: str) -> Optional[aiosqlite.Row]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        return await _fetchone(db, "SELECT * FROM players WHERE discord_id = ?", (discord_id,))


async def get_all_players() -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute("SELECT * FROM players ORDER BY username")
        return await cursor.fetchall()


# --- Scores ---

async def insert_score(player_id: int, game_date: str, round_scores: list[int], final_score: int, is_legacy: bool = False) -> bool:
    """Returns True if inserted, False if already exists (first post wins)."""
    async with aiosqlite.connect(DB_PATH) as db:
        try:
            await db.execute(
                "INSERT INTO scores (player_id, game_date, round_scores, final_score, is_legacy) VALUES (?, ?, ?, ?, ?)",
                (player_id, game_date, json.dumps(round_scores), final_score, 1 if is_legacy else 0)
            )
            await db.commit()
            return True
        except aiosqlite.IntegrityError:
            return False


async def get_score(player_id: int, game_date: str) -> Optional[aiosqlite.Row]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        return await _fetchone(db, "SELECT * FROM scores WHERE player_id = ? AND game_date = ?", (player_id, game_date))


async def get_scores_for_date(game_date: str) -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """SELECT s.*, p.discord_id, p.username
               FROM scores s JOIN players p ON s.player_id = p.id
               WHERE s.game_date = ? AND s.is_legacy = 0
               ORDER BY s.final_score DESC""",
            (game_date,)
        )
        return await cursor.fetchall()


def _iso_week_date_range(iso_year: int, iso_week: int) -> tuple[str, str]:
    import datetime as _dt
    jan4 = _dt.date(iso_year, 1, 4)
    week_start = jan4 + _dt.timedelta(weeks=iso_week - 1) - _dt.timedelta(days=jan4.isoweekday() - 1)
    week_end = week_start + _dt.timedelta(days=6)
    return week_start.isoformat(), week_end.isoformat()


async def get_scores_for_week(iso_year: int, iso_week: int) -> list:
    start, end = _iso_week_date_range(iso_year, iso_week)
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """SELECT s.*, p.discord_id, p.username
               FROM scores s JOIN players p ON s.player_id = p.id
               WHERE s.game_date BETWEEN ? AND ? AND s.is_legacy = 0
               ORDER BY s.game_date, s.final_score DESC""",
            (start, end)
        )
        return await cursor.fetchall()


async def get_scores_for_month(year: int, month: int) -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        prefix = f"{year:04d}-{month:02d}"
        cursor = await db.execute(
            """SELECT s.*, p.discord_id, p.username
               FROM scores s JOIN players p ON s.player_id = p.id
               WHERE s.game_date LIKE ? AND s.is_legacy = 0
               ORDER BY s.game_date, s.final_score DESC""",
            (f"{prefix}%",)
        )
        return await cursor.fetchall()


async def get_player_scores(player_id: int, limit: int = 30) -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            "SELECT * FROM scores WHERE player_id = ? ORDER BY game_date DESC LIMIT ?",
            (player_id, limit)
        )
        return await cursor.fetchall()


async def get_player_all_scores(player_id: int) -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            "SELECT * FROM scores WHERE player_id = ? AND is_legacy = 0 ORDER BY game_date",
            (player_id,)
        )
        return await cursor.fetchall()


async def get_player_previous_score(player_id: int, before_date: str) -> Optional[aiosqlite.Row]:
    """Returns the most recent non-legacy score for a player strictly before before_date."""
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        return await _fetchone(db,
            "SELECT final_score, game_date FROM scores "
            "WHERE player_id = ? AND is_legacy = 0 AND game_date < ? "
            "ORDER BY game_date DESC LIMIT 1",
            (player_id, before_date)
        )


async def get_player_cumulative_score(player_id: int) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        row = await _fetchone(db, "SELECT COALESCE(SUM(final_score), 0) as total FROM scores WHERE player_id = ?", (player_id,))
        return row[0] if row else 0


async def get_player_perfect_rounds_count(player_id: int) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            "SELECT round_scores FROM scores WHERE player_id = ? AND is_legacy = 0",
            (player_id,)
        )
        rows = await cursor.fetchall()
        count = 0
        for row in rows:
            rounds = json.loads(row["round_scores"])
            count += sum(1 for r in rounds if r == 100)
        return count


async def get_player_69_count(player_id: int) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        row = await _fetchone(db,
            "SELECT COUNT(*) FROM achievements WHERE player_id = ? AND achievement_type = 'sixty_nine'",
            (player_id,)
        )
        return row[0] if row else 0


async def get_player_fumble_count(player_id: int) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        row = await _fetchone(db,
            "SELECT COUNT(*) FROM achievements WHERE player_id = ? AND achievement_type = 'fumble'",
            (player_id,)
        )
        return row[0] if row else 0


async def get_all_time_leaderboard() -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """SELECT p.discord_id, p.username,
                      COALESCE(SUM(s.final_score), 0) as total,
                      COUNT(s.id) as games_played,
                      COALESCE(AVG(s.final_score), 0) as avg_score,
                      COALESCE(MAX(s.final_score), 0) as best_score
               FROM players p
               LEFT JOIN scores s ON s.player_id = p.id
               GROUP BY p.id
               ORDER BY best_score DESC"""
        )
        return await cursor.fetchall()


async def get_all_time_lowest_leaderboard() -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """SELECT p.discord_id, p.username,
                      MIN(s.final_score) as worst_score,
                      COUNT(s.id) as games_played,
                      COALESCE(AVG(s.final_score), 0) as avg_score
               FROM players p
               JOIN scores s ON s.player_id = p.id AND s.is_legacy = 0
               GROUP BY p.id
               ORDER BY worst_score ASC"""
        )
        return await cursor.fetchall()


async def get_player_game_count(player_id: int) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        row = await _fetchone(db,
            "SELECT COUNT(*) FROM scores WHERE player_id = ? AND is_legacy = 0",
            (player_id,)
        )
        return row[0] if row else 0


async def get_player_rolling_avg(player_id: int, days: int = 30) -> Optional[float]:
    from config import mt_today
    cutoff = (mt_today() - timedelta(days=days)).isoformat()
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        row = await _fetchone(db,
            "SELECT AVG(final_score) FROM scores WHERE player_id = ? AND is_legacy = 0 AND game_date >= ?",
            (player_id, cutoff)
        )
        return row[0] if row and row[0] is not None else None


# --- Config ---

async def get_config(key: str) -> Optional[str]:
    async with aiosqlite.connect(DB_PATH) as db:
        row = await _fetchone(db, "SELECT value FROM bot_config WHERE key = ?", (key,))
        return row[0] if row else None


async def set_config(key: str, value: str):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT INTO bot_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value)
        )
        await db.commit()


# --- Summaries ---

async def mark_summary_posted(summary_type: str, period: str):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT OR IGNORE INTO summaries_posted (summary_type, period) VALUES (?, ?)",
            (summary_type, period)
        )
        await db.commit()


async def is_summary_posted(summary_type: str, period: str) -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        row = await _fetchone(db,
            "SELECT 1 FROM summaries_posted WHERE summary_type = ? AND period = ?",
            (summary_type, period)
        )
        return row is not None


# --- Achievements ---

async def record_achievement(player_id: int, achievement_type: str, period: str, metadata: dict = None):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT INTO achievements (player_id, achievement_type, period, metadata) VALUES (?, ?, ?, ?)",
            (player_id, achievement_type, period, json.dumps(metadata) if metadata else None)
        )
        await db.commit()


async def has_achievement(player_id: int, achievement_type: str, period: str) -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        row = await _fetchone(db,
            "SELECT 1 FROM achievements WHERE player_id = ? AND achievement_type = ? AND period = ?",
            (player_id, achievement_type, period)
        )
        return row is not None


async def get_player_achievements(player_id: int) -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            "SELECT * FROM achievements WHERE player_id = ? ORDER BY created_at DESC",
            (player_id,)
        )
        return await cursor.fetchall()


# --- Weekly / Monthly helpers ---

def _row_discord_id(row) -> Optional[str]:
    return row["discord_id"] if "discord_id" in row.keys() else None


def compute_daily_highlights(scores: list) -> dict:
    from config import ROUND_WEIGHTS
    players = [(row["username"], _row_discord_id(row), json.loads(row["round_scores"])) for row in scores]
    count = len(players)
    round_avgs = [sum(rounds[i] for _, _, rounds in players) / count for i in range(5)]
    hardest_idx = min(range(5), key=lambda i: round_avgs[i])

    shot = None
    if count >= 2:
        for name, did, rounds in players:
            for i, score in enumerate(rounds):
                # Compare against everyone else so a player can't drag the baseline toward themselves.
                others_avg = (round_avgs[i] * count - score) / (count - 1)
                value = (score - others_avg) * ROUND_WEIGHTS[i]
                if value > 0 and (shot is None or value > shot["value"]):
                    shot = {"username": name, "discord_id": did, "round": i + 1, "score": score,
                            "group_avg": others_avg, "value": value}

    whiff = None
    for name, did, rounds in players:
        for i, score in enumerate(rounds):
            cost = (100 - score) * ROUND_WEIGHTS[i]
            if cost > 0 and (whiff is None or cost > whiff["cost"]):
                whiff = {"username": name, "discord_id": did, "round": i + 1, "score": score, "cost": cost}

    return {
        "group_avg": sum(row["final_score"] for row in scores) / count,
        "player_count": count,
        "hardest_round": hardest_idx + 1,
        "hardest_round_avg": round_avgs[hardest_idx],
        "shot": shot,
        "whiff": whiff,
    }


def compute_period_highlights(all_scores: list) -> dict | None:
    if not all_scores:
        return None
    by_date: dict[str, list] = {}
    for row in all_scores:
        by_date.setdefault(row["game_date"], []).append(row)

    hardest_date = min(
        by_date,
        key=lambda d: sum(r["final_score"] for r in by_date[d]) / len(by_date[d]),
    )
    hardest_rows = by_date[hardest_date]
    hardest_avg = sum(r["final_score"] for r in hardest_rows) / len(hardest_rows)

    best_row = max(all_scores, key=lambda r: r["final_score"])

    best_shot = None
    worst_whiff = None
    for d, day_rows in by_date.items():
        day_h = compute_daily_highlights(day_rows)
        if day_h["shot"] and (best_shot is None or day_h["shot"]["value"] > best_shot["value"]):
            best_shot = {**day_h["shot"], "game_date": d}
        if day_h["whiff"] and (worst_whiff is None or day_h["whiff"]["cost"] > worst_whiff["cost"]):
            worst_whiff = {**day_h["whiff"], "game_date": d}

    return {
        "group_avg": sum(r["final_score"] for r in all_scores) / len(all_scores),
        "total_games": len(all_scores),
        "hardest_day": {"game_date": hardest_date, "avg": hardest_avg},
        "high_game": {
            "username": best_row["username"],
            "discord_id": _row_discord_id(best_row),
            "score": best_row["final_score"],
            "game_date": best_row["game_date"],
        },
        "shot": best_shot,
        "whiff": worst_whiff,
    }


async def get_weekly_bungus(iso_year: int, iso_week: int) -> dict | None:
    """Return the player with the single worst submitted game that week (no missed-day zeros)."""
    all_scores = await get_scores_for_week(iso_year, iso_week)
    if not all_scores:
        return None
    worst_row = min(all_scores, key=lambda r: r["final_score"])
    return {
        "discord_id": worst_row["discord_id"],
        "username": worst_row["username"],
        "worst_score": worst_row["final_score"],
        "game_date": worst_row["game_date"],
    }


async def compute_weekly_scores(iso_year: int, iso_week: int) -> list[dict]:
    all_scores = await get_scores_for_week(iso_year, iso_week)

    player_scores: dict[str, dict] = {}
    for row in all_scores:
        pid = row["discord_id"]
        if pid not in player_scores:
            player_scores[pid] = {
                "player_id": row["player_id"],
                "discord_id": row["discord_id"],
                "username": row["username"],
                "daily_scores": [],
            }
        player_scores[pid]["daily_scores"].append(row["final_score"])

    results = []
    for pid, data in player_scores.items():
        daily = data["daily_scores"]
        padded = sorted(daily + [0] * (7 - len(daily)))
        kept = padded[2:]  # 5 scores after dropping 2 lowest
        weekly_total = sum(kept)
        weekly_avg = weekly_total / 5 if kept else 0
        best = max(daily) if daily else 0
        results.append({
            "player_id": data["player_id"],
            "discord_id": data["discord_id"],
            "username": data["username"],
            "weekly_score": weekly_total,
            "weekly_avg": weekly_avg,
            "best_score": best,
            "games_played": len(daily),
        })

    all_players = await get_all_players()
    existing_ids = {r["discord_id"] for r in results}
    for p in all_players:
        if p["discord_id"] not in existing_ids and not p["discord_id"].startswith("seed:"):
            results.append({
                "player_id": p["id"], "discord_id": p["discord_id"], "username": p["username"],
                "weekly_score": 0, "weekly_avg": 0.0, "best_score": 0, "games_played": 0,
            })

    results.sort(key=lambda x: x["weekly_score"], reverse=True)
    return results


async def compute_monthly_scores(year: int, month: int) -> list[dict]:
    import calendar
    from config import MONTH_DROPS
    all_scores = await get_scores_for_month(year, month)
    days_in_month = calendar.monthrange(year, month)[1]

    player_data: dict[str, dict] = {}
    for row in all_scores:
        pid = row["discord_id"]
        if pid not in player_data:
            player_data[pid] = {
                "discord_id": row["discord_id"], "username": row["username"],
                "games_played": 0, "best_score": 0, "daily_scores": [],
            }
        player_data[pid]["games_played"] += 1
        player_data[pid]["daily_scores"].append(row["final_score"])
        if row["final_score"] > player_data[pid]["best_score"]:
            player_data[pid]["best_score"] = row["final_score"]

    results = []
    for d in player_data.values():
        daily = d["daily_scores"]
        padded = sorted(daily + [0] * (days_in_month - len(daily)))
        kept = padded[MONTH_DROPS:]
        monthly_score = sum(kept)
        kept_count = days_in_month - MONTH_DROPS
        monthly_avg = monthly_score / kept_count if kept_count > 0 else 0
        results.append({
            "discord_id": d["discord_id"],
            "username": d["username"],
            "monthly_score": monthly_score,
            "monthly_avg": monthly_avg,
            "best_score": d["best_score"],
            "games_played": d["games_played"],
        })

    results.sort(key=lambda x: x["monthly_score"], reverse=True)
    return results


async def get_player_month_game_count(player_id: int, year: int, month: int) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        prefix = f"{year:04d}-{month:02d}"
        row = await _fetchone(db,
            "SELECT COUNT(*) FROM scores WHERE player_id = ? AND game_date LIKE ? AND is_legacy = 0",
            (player_id, f"{prefix}%")
        )
        return row[0] if row else 0


async def get_player_prev_month_avg(player_id: int, year: int, month: int) -> Optional[float]:
    if month == 1:
        prev_year, prev_month = year - 1, 12
    else:
        prev_year, prev_month = year, month - 1
    prefix = f"{prev_year:04d}-{prev_month:02d}"
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        row = await _fetchone(db,
            "SELECT AVG(final_score) FROM scores WHERE player_id = ? AND game_date LIKE ? AND is_legacy = 0",
            (player_id, f"{prefix}%")
        )
        return row[0] if row and row[0] is not None else None


async def get_player_current_month_avg(player_id: int, year: int, month: int) -> Optional[float]:
    prefix = f"{year:04d}-{month:02d}"
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        row = await _fetchone(db,
            "SELECT AVG(final_score) FROM scores WHERE player_id = ? AND game_date LIKE ? AND is_legacy = 0",
            (player_id, f"{prefix}%")
        )
        return row[0] if row and row[0] is not None else None


async def has_legacy_scores() -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        row = await _fetchone(db, "SELECT 1 FROM scores WHERE is_legacy = 1 LIMIT 1")
        return row is not None


# --- Seeding / Linking ---

async def seed_score(discord_id: str, username: str, final_score: int):
    """Seed a legacy score (all-time leaderboard only, excluded from weekly/monthly)."""
    player_id = await upsert_player(discord_id, username)
    game_date = f"2000-01-{(player_id % 28) + 1:02d}"
    await insert_score(player_id, game_date, [0, 0, 0, 0, 0], final_score, is_legacy=True)


async def link_player(username: str, real_discord_id: str) -> bool:
    """Link a seeded player to their real Discord ID, merging their history."""
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        seed_row = await _fetchone(db,
            "SELECT id FROM players WHERE username = ? AND discord_id LIKE 'seed:%'",
            (username,)
        )
        if seed_row is None:
            return False
        seeded_id = seed_row["id"]

        existing = await _fetchone(db, "SELECT id FROM players WHERE discord_id = ?", (real_discord_id,))
        if existing:
            await db.execute("UPDATE scores SET player_id = ? WHERE player_id = ?", (existing["id"], seeded_id))
            await db.execute("UPDATE achievements SET player_id = ? WHERE player_id = ?", (existing["id"], seeded_id))
            await db.execute("DELETE FROM players WHERE id = ?", (seeded_id,))
        else:
            await db.execute("UPDATE players SET discord_id = ? WHERE id = ?", (real_discord_id, seeded_id))

        await db.commit()
        return True


# --- Weekly Teams ---

async def get_weekly_teams(iso_year: int, iso_week: int) -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """SELECT wt.*, p.discord_id, p.username
               FROM weekly_teams wt
               JOIN players p ON wt.player_id = p.id
               WHERE wt.iso_year = ? AND wt.iso_week = ?
               ORDER BY wt.team_key, wt.draft_rank IS NULL, wt.draft_rank, p.username""",
            (iso_year, iso_week),
        )
        return await cursor.fetchall()


async def get_team_map_for_week(iso_year: int, iso_week: int) -> dict[str, str]:
    rows = await get_weekly_teams(iso_year, iso_week)
    return {row["discord_id"]: row["team_key"] for row in rows}


async def get_team_map_for_date(game_date: str) -> dict[str, str]:
    iso_year, iso_week, _ = date.fromisoformat(game_date).isocalendar()
    return await get_team_map_for_week(iso_year, iso_week)


async def save_weekly_team_member(
    iso_year: int,
    iso_week: int,
    player_id: int,
    team_key: str,
    draft_rank: Optional[int],
    draft_avg: float,
    joined_midweek: bool = False,
):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            """INSERT OR IGNORE INTO weekly_teams
               (iso_year, iso_week, player_id, team_key, draft_rank, draft_avg, joined_midweek)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (iso_year, iso_week, player_id, team_key, draft_rank, draft_avg, 1 if joined_midweek else 0),
        )
        await db.commit()


async def save_weekly_team_roster(iso_year: int, iso_week: int, entries: list[dict]):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.executemany(
            """INSERT OR IGNORE INTO weekly_teams
               (iso_year, iso_week, player_id, team_key, draft_rank, draft_avg, joined_midweek)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            [
                (
                    iso_year,
                    iso_week,
                    e["player_id"],
                    e["team_key"],
                    e.get("draft_rank"),
                    e.get("draft_avg", 0.0),
                    1 if e.get("joined_midweek") else 0,
                )
                for e in entries
            ],
        )
        await db.commit()


async def save_weekly_team_result(
    iso_year: int,
    iso_week: int,
    winner_team: Optional[str],
    magma_points: int,
    ocean_points: int,
    tiebreaker_used: bool = False,
):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            """INSERT OR IGNORE INTO weekly_team_results
               (iso_year, iso_week, winner_team, magma_points, ocean_points, tiebreaker_used)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (iso_year, iso_week, winner_team, magma_points, ocean_points, 1 if tiebreaker_used else 0),
        )
        await db.commit()


async def get_player_team_record(player_id: int) -> tuple[int, int, int]:
    """Returns (wins, losses, ties) for completed weekly team battles the player participated in."""
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """SELECT wt.team_key, r.winner_team
               FROM weekly_teams wt
               JOIN weekly_team_results r
                 ON wt.iso_year = r.iso_year AND wt.iso_week = r.iso_week
               WHERE wt.player_id = ?""",
            (player_id,),
        )
        rows = await cursor.fetchall()
    wins = losses = ties = 0
    for row in rows:
        if row["winner_team"] is None:
            ties += 1
        elif row["winner_team"] == row["team_key"]:
            wins += 1
        else:
            losses += 1
    return wins, losses, ties
