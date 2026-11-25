"""
Weekly team draft, mid-week latecomer assignment, weighted challenges, and Discord role sync.
"""

import json
import logging
from datetime import date, datetime
from typing import Optional

import discord

import achievements as ach
import database as db
from config import TEAMS, TEAM_CHALLENGE_WEIGHTS, TEAM_BATTLE_LAUNCH, TIMEZONE, mt_now

log = logging.getLogger(__name__)


def is_team_battle_active(now: Optional[datetime] = None) -> bool:
    """Returns True once the Monday launch time (Nov 30, 2026 7:00 AM MT) has arrived."""
    current = now if now is not None else mt_now()
    if current.tzinfo is None:
        current = TIMEZONE.localize(current)
    return current >= TEAM_BATTLE_LAUNCH


async def draft_weekly_teams(iso_year: int, iso_week: int, prev_year: int, prev_week: int) -> list:
    """Snake-draft eligible players from the prior week into Team Magma and Team Ocean."""
    existing = await db.get_weekly_teams(iso_year, iso_week)
    if existing:
        return existing

    prev_scores = await db.compute_weekly_scores(prev_year, prev_week)
    eligible = [p for p in prev_scores if p["games_played"] > 0]
    if len(eligible) < 2:
        return []

    eligible.sort(
        key=lambda p: (-p["weekly_avg"], -p["games_played"], -p["best_score"], p["username"].lower())
    )

    entries = []
    for idx, player in enumerate(eligible):
        team_key = "magma" if (idx % 4 in (0, 3)) else "ocean"
        entries.append({
            "player_id": player["player_id"],
            "team_key": team_key,
            "draft_rank": idx + 1,
            "draft_avg": player["weekly_avg"],
            "joined_midweek": False,
        })

    await db.save_weekly_team_roster(iso_year, iso_week, entries)
    return await db.get_weekly_teams(iso_year, iso_week)


async def assign_latecomer(iso_year: int, iso_week: int, player_id: int) -> Optional[str]:
    """Assign an undrafted mid-week player to the smaller or underdog team. Returns team_key or None."""
    roster = await db.get_weekly_teams(iso_year, iso_week)
    if not roster:
        return None
    if any(r["player_id"] == player_id for r in roster):
        return None

    magma = [r for r in roster if r["team_key"] == "magma"]
    ocean = [r for r in roster if r["team_key"] == "ocean"]

    if len(magma) < len(ocean):
        team_key = "magma"
    elif len(ocean) < len(magma):
        team_key = "ocean"
    else:
        magma_strength = sum(r["draft_avg"] for r in magma)
        ocean_strength = sum(r["draft_avg"] for r in ocean)
        team_key = "magma" if magma_strength <= ocean_strength else "ocean"

    await db.save_weekly_team_member(
        iso_year, iso_week, player_id, team_key, None, 0.0, joined_midweek=True
    )
    return team_key


def _score_positive(magma_val: float, ocean_val: float, weight: int) -> tuple[int, int, str]:
    if abs(magma_val - ocean_val) < 1e-9:
        half = weight // 2
        return half, half, "tie"
    if magma_val > ocean_val:
        return weight, 0, "magma"
    return 0, weight, "ocean"


def _score_negative_rate(magma_val: float, ocean_val: float, weight: int) -> tuple[int, int, str]:
    if magma_val == 0 and ocean_val == 0:
        return 0, 0, "none"
    if abs(magma_val - ocean_val) < 1e-9:
        half = int(weight / 2)
        return half, half, "tie"
    if magma_val > ocean_val:
        return weight, 0, "magma"
    return 0, weight, "ocean"


def _score_single_offender(has_magma: bool, has_ocean: bool, weight: int) -> tuple[int, int, str]:
    if has_magma and has_ocean:
        half = int(weight / 2)
        return half, half, "tie"
    if has_magma:
        return weight, 0, "magma"
    if has_ocean:
        return 0, weight, "ocean"
    return 0, 0, "none"


async def compute_team_battle(iso_year: int, iso_week: int) -> Optional[dict]:
    """Compute the full weighted scorecard for a week's team battle."""
    roster = await db.get_weekly_teams(iso_year, iso_week)
    if not roster:
        return None

    members = {
        "magma": [dict(r) for r in roster if r["team_key"] == "magma"],
        "ocean": [dict(r) for r in roster if r["team_key"] == "ocean"],
    }
    if not members["magma"] or not members["ocean"]:
        return None

    member_team = {r["discord_id"]: r["team_key"] for r in roster}
    week_scores = await db.get_scores_for_week(iso_year, iso_week)
    weekly_data = await db.compute_weekly_scores(iso_year, iso_week)
    weekly_avg_by_did = {d["discord_id"]: d["weekly_avg"] for d in weekly_data}

    team_scores = {"magma": [], "ocean": []}
    for row in week_scores:
        tk = member_team.get(row["discord_id"])
        if tk:
            team_scores[tk].append(row)

    total_games = len(team_scores["magma"]) + len(team_scores["ocean"])
    w = TEAM_CHALLENGE_WEIGHTS

    drop2 = {
        k: sum(weekly_avg_by_did.get(m["discord_id"], 0.0) for m in members[k]) / len(members[k])
        for k in ("magma", "ocean")
    }
    high_game = {
        k: max((s["final_score"] for s in team_scores[k]), default=0)
        for k in ("magma", "ocean")
    }

    by_date: dict[str, dict[str, list[int]]] = {}
    for row in week_scores:
        tk = member_team.get(row["discord_id"])
        if tk:
            by_date.setdefault(row["game_date"], {"magma": [], "ocean": []})[tk].append(row["final_score"])
    sweeps = {"magma": 0, "ocean": 0}
    for day_groups in by_date.values():
        m_avg = sum(day_groups["magma"]) / len(day_groups["magma"]) if day_groups["magma"] else 0.0
        o_avg = sum(day_groups["ocean"]) / len(day_groups["ocean"]) if day_groups["ocean"] else 0.0
        if m_avg > o_avg:
            sweeps["magma"] += 1
        elif o_avg > m_avg:
            sweeps["ocean"] += 1

    r5_vals = {
        k: [json.loads(s["round_scores"])[4] for s in team_scores[k]]
        for k in ("magma", "ocean")
    }
    clutch_r5 = {
        k: (sum(r5_vals[k]) / len(r5_vals[k])) if r5_vals[k] else 0.0
        for k in ("magma", "ocean")
    }

    raw_100s = {
        k: sum(1 for s in team_scores[k] for r in json.loads(s["round_scores"]) if r == 100)
        for k in ("magma", "ocean")
    }
    rate_100s = {k: raw_100s[k] / len(members[k]) for k in ("magma", "ocean")}

    raw_fumbles = {
        k: sum(1 for s in team_scores[k] if ach.is_fumble(json.loads(s["round_scores"]))[0])
        for k in ("magma", "ocean")
    }
    rate_fumbles = {k: raw_fumbles[k] / len(members[k]) for k in ("magma", "ocean")}

    all_team_scores = team_scores["magma"] + team_scores["ocean"]
    bungus_info = None
    has_bungus = {"magma": False, "ocean": False}
    if all_team_scores:
        min_game = min(s["final_score"] for s in all_team_scores)
        worst_games = [s for s in all_team_scores if s["final_score"] == min_game]
        for s in worst_games:
            has_bungus[member_team[s["discord_id"]]] = True
        bungus_info = {
            "score": min_game,
            "holders": [
                {"username": s["username"], "team": member_team[s["discord_id"]], "game_date": s["game_date"]}
                for s in worst_games
            ],
        }

    lost_bud_info = None
    has_lost_bud = {"magma": False, "ocean": False}
    if all_team_scores:
        min_round = 101
        worst_rounds = []
        for s in all_team_scores:
            for idx, val in enumerate(json.loads(s["round_scores"]), 1):
                if val < min_round:
                    min_round = val
                    worst_rounds = [(s, idx)]
                elif val == min_round:
                    worst_rounds.append((s, idx))
        for s, _ in worst_rounds:
            has_lost_bud[member_team[s["discord_id"]]] = True
        lost_bud_info = {
            "score": min_round,
            "holders": [
                {
                    "username": s["username"],
                    "team": member_team[s["discord_id"]],
                    "round": r_idx,
                    "game_date": s["game_date"],
                }
                for s, r_idx in worst_rounds
            ],
        }

    if total_games == 0:
        zero = (0, 0, "none")
        pts_drop2 = pts_high = pts_sweeps = pts_r5 = pts_100s = pts_bungus = pts_bud = pts_fumble = zero
    else:
        pts_drop2 = _score_positive(drop2["magma"], drop2["ocean"], w["drop2_avg"])
        pts_high = _score_positive(high_game["magma"], high_game["ocean"], w["high_game"])
        pts_sweeps = _score_positive(sweeps["magma"], sweeps["ocean"], w["daily_sweeps"])
        pts_r5 = _score_positive(clutch_r5["magma"], clutch_r5["ocean"], w["clutch_r5"])
        pts_100s = _score_positive(rate_100s["magma"], rate_100s["ocean"], w["most_100s"])
        pts_bungus = _score_single_offender(has_bungus["magma"], has_bungus["ocean"], w["bungus_tax"])
        pts_bud = _score_single_offender(has_lost_bud["magma"], has_lost_bud["ocean"], w["lost_bud"])
        pts_fumble = _score_negative_rate(rate_fumbles["magma"], rate_fumbles["ocean"], w["fumble_tax"])

    categories = [
        {
            "key": "drop2_avg", "emoji": "🏆", "label": "Drop-2 Avg", "weight": w["drop2_avg"],
            "magma_display": f"{drop2['magma']:.1f}", "ocean_display": f"{drop2['ocean']:.1f}",
            "magma_pts": pts_drop2[0], "ocean_pts": pts_drop2[1], "outcome": pts_drop2[2],
        },
        {
            "key": "high_game", "emoji": "⚡", "label": "High Game", "weight": w["high_game"],
            "magma_display": str(high_game["magma"]), "ocean_display": str(high_game["ocean"]),
            "magma_pts": pts_high[0], "ocean_pts": pts_high[1], "outcome": pts_high[2],
        },
        {
            "key": "daily_sweeps", "emoji": "📅", "label": "Daily Sweeps", "weight": w["daily_sweeps"],
            "magma_display": str(sweeps["magma"]), "ocean_display": str(sweeps["ocean"]),
            "magma_pts": pts_sweeps[0], "ocean_pts": pts_sweeps[1], "outcome": pts_sweeps[2],
        },
        {
            "key": "clutch_r5", "emoji": "🎯", "label": "Clutch R5", "weight": w["clutch_r5"],
            "magma_display": f"{clutch_r5['magma']:.1f}", "ocean_display": f"{clutch_r5['ocean']:.1f}",
            "magma_pts": pts_r5[0], "ocean_pts": pts_r5[1], "outcome": pts_r5[2],
        },
        {
            "key": "most_100s", "emoji": "💯", "label": "Most 100s", "weight": w["most_100s"],
            "magma_display": f"{rate_100s['magma']:.1f}/pl ({raw_100s['magma']})",
            "ocean_display": f"{rate_100s['ocean']:.1f}/pl ({raw_100s['ocean']})",
            "magma_pts": pts_100s[0], "ocean_pts": pts_100s[1], "outcome": pts_100s[2],
        },
        {
            "key": "bungus_tax", "emoji": "💩", "label": "Bungus Tax", "weight": w["bungus_tax"],
            "detail": bungus_info,
            "magma_pts": pts_bungus[0], "ocean_pts": pts_bungus[1], "outcome": pts_bungus[2],
        },
        {
            "key": "lost_bud", "emoji": "🪓", "label": "Lost Bud", "weight": w["lost_bud"],
            "detail": lost_bud_info,
            "magma_pts": pts_bud[0], "ocean_pts": pts_bud[1], "outcome": pts_bud[2],
        },
        {
            "key": "fumble_tax", "emoji": "🤦", "label": "Fumble Tax", "weight": w["fumble_tax"],
            "magma_display": f"{rate_fumbles['magma']:.2f}/pl ({raw_fumbles['magma']})",
            "ocean_display": f"{rate_fumbles['ocean']:.2f}/pl ({raw_fumbles['ocean']})",
            "magma_pts": pts_fumble[0], "ocean_pts": pts_fumble[1], "outcome": pts_fumble[2],
        },
    ]

    magma_points = sum(c["magma_pts"] for c in categories)
    ocean_points = sum(c["ocean_pts"] for c in categories)

    winner = None
    tiebreaker_used = False
    if total_games > 0:
        if magma_points > ocean_points:
            winner = "magma"
        elif ocean_points > magma_points:
            winner = "ocean"
        elif abs(drop2["magma"] - drop2["ocean"]) >= 1e-9:
            winner = "magma" if drop2["magma"] > drop2["ocean"] else "ocean"
            tiebreaker_used = True

    return {
        "iso_year": iso_year,
        "iso_week": iso_week,
        "members": members,
        "categories": categories,
        "magma_points": magma_points,
        "ocean_points": ocean_points,
        "winner": winner,
        "tiebreaker_used": tiebreaker_used,
        "total_games": total_games,
    }


async def get_daily_team_summary(game_date: str) -> Optional[dict]:
    """Return overall team battle points and a single day's team averages, if teams exist that week."""
    if not is_team_battle_active():
        return None
    iso_year, iso_week, _ = date.fromisoformat(game_date).isocalendar()
    battle = await compute_team_battle(iso_year, iso_week)
    if battle is None:
        return None

    team_map = {
        m["discord_id"]: key
        for key in ("magma", "ocean")
        for m in battle["members"][key]
    }
    day_scores = await db.get_scores_for_date(game_date)
    magma_scores = [s["final_score"] for s in day_scores if team_map.get(s["discord_id"]) == "magma"]
    ocean_scores = [s["final_score"] for s in day_scores if team_map.get(s["discord_id"]) == "ocean"]
    return {
        "iso_week": iso_week,
        "team_map": team_map,
        "magma_points": battle["magma_points"],
        "ocean_points": battle["ocean_points"],
        "magma_day_avg": (sum(magma_scores) / len(magma_scores)) if magma_scores else None,
        "ocean_day_avg": (sum(ocean_scores) / len(ocean_scores)) if ocean_scores else None,
    }


async def _ensure_team_roles(guild: discord.Guild) -> dict[str, discord.Role]:
    roles = {}
    for key, info in TEAMS.items():
        role = discord.utils.get(guild.roles, name=info["role_name"])
        if role is None:
            role = await guild.create_role(
                name=info["role_name"],
                color=discord.Color(info["color"]),
                hoist=True,
                reason="MapTapper 3000 weekly team battle",
            )
        elif not role.hoist or role.color.value != info["color"]:
            await role.edit(
                color=discord.Color(info["color"]),
                hoist=True,
                reason="MapTapper 3000 weekly team role sync",
            )
        roles[key] = role
    return roles


async def sync_team_roles(guild: Optional[discord.Guild], roster: list):
    """Assign hoisted colored roles to current team members and strip old team roles."""
    if guild is None:
        return
    try:
        roles = await _ensure_team_roles(guild)
    except (discord.Forbidden, discord.HTTPException):
        log.warning("Unable to create or update team roles in guild %s", guild.id)
        return

    desired = {str(r["discord_id"]): r["team_key"] for r in roster}
    team_role_ids = {role.id for role in roles.values()}

    for member in guild.members:
        if member.bot:
            continue
        target_key = desired.get(str(member.id))
        target_role = roles[target_key] if target_key else None
        to_remove = [r for r in member.roles if r.id in team_role_ids and r != target_role]
        try:
            if to_remove:
                await member.remove_roles(*to_remove, reason="Weekly team draft sync")
            if target_role and target_role not in member.roles:
                await member.add_roles(target_role, reason="Weekly team draft sync")
        except (discord.Forbidden, discord.HTTPException):
            log.warning("Unable to update team roles for member %s", member.id)


async def assign_member_team_role(member: discord.Member, team_key: str):
    """Assign a single mid-week newcomer's team role."""
    if not isinstance(member, discord.Member) or member.guild is None:
        return
    try:
        roles = await _ensure_team_roles(member.guild)
        target_role = roles[team_key]
        other_roles = [r for k, r in roles.items() if k != team_key and r in member.roles]
        if other_roles:
            await member.remove_roles(*other_roles, reason="Mid-week team draft")
        if target_role not in member.roles:
            await member.add_roles(target_role, reason="Mid-week team draft")
    except (discord.Forbidden, discord.HTTPException):
        log.warning("Unable to assign mid-week team role for member %s", member.id)
