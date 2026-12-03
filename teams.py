"""
Weekly team draft, mid-week latecomer assignment, hybrid play-by-play scoring, and Discord role sync.
"""

import json
import logging
from datetime import date, datetime
from typing import Optional

import discord

import achievements as ach
import database as db
from config import TEAMS, TEAM_BATTLE_LAUNCH, TEAM_DAILY_WEIGHTS, TEAM_WEEKLY_WEIGHTS, TIMEZONE, mt_now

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


def _score_single_offender(has_magma: bool, has_ocean: bool, weight: int) -> tuple[int, int, str]:
    if has_magma and has_ocean:
        half = int(weight / 2)
        return half, half, "tie"
    if has_magma:
        return weight, 0, "magma"
    if has_ocean:
        return 0, weight, "ocean"
    return 0, 0, "none"


def _daily_top3_awards(day_scores: list, member_team: dict[str, str], prizes: list[int]) -> dict[str, tuple[int, list[tuple[int, int]]]]:
    """Return {team_key: (points, [(rank, score), ...])} splitting tied places cleanly."""
    ranked = sorted(day_scores, key=lambda s: s["final_score"], reverse=True)
    awards: dict[str, list[tuple[int, int, int]]] = {"magma": [], "ocean": []}

    idx = 0
    while idx < len(ranked) and idx < len(prizes):
        score = ranked[idx]["final_score"]
        tie_group = [ranked[idx]]
        while idx + len(tie_group) < len(ranked) and ranked[idx + len(tie_group)]["final_score"] == score:
            tie_group.append(ranked[idx + len(tie_group)])

        pool = sum(prizes[idx : idx + len(tie_group)])
        each_pts = pool // len(tie_group)
        if each_pts > 0:
            for row in tie_group:
                tk = member_team[row["discord_id"]]
                awards[tk].append((idx + 1, score, each_pts))
        idx += len(tie_group)

    result = {}
    for k in ("magma", "ocean"):
        pts = sum(x[2] for x in awards[k])
        places = [(x[0], x[1]) for x in awards[k]]
        result[k] = (pts, places)
    return result


def _format_top3_label(places: list[tuple[int, int]]) -> str:
    if len(places) == 3 and [r for r, _ in places] == [1, 2, 3]:
        scores = ", ".join(str(s) for _, s in places)
        return f"Top 3 sweep ({scores})"
    parts = [f"#{r} ({s})" for r, s in places]
    return " & ".join(parts) + (" score" if len(parts) == 1 else " scores")


def _compute_day_breakdown(
    game_date: str,
    day_scores: list,
    members: dict[str, list[dict]],
    member_team: dict[str, str],
) -> dict:
    dw = TEAM_DAILY_WEIGHTS
    by_team = {"magma": [], "ocean": []}
    for row in day_scores:
        tk = member_team.get(row["discord_id"])
        if tk:
            by_team[tk].append(row)

    avgs = {
        k: (sum(s["final_score"] for s in by_team[k]) / len(by_team[k])) if by_team[k] else None
        for k in ("magma", "ocean")
    }

    events: dict[str, list[tuple[int, str, str]]] = {"magma": [], "ocean": []}

    # 1. Daily team average win
    m_avg = avgs["magma"] if avgs["magma"] is not None else 0.0
    o_avg = avgs["ocean"] if avgs["ocean"] is not None else 0.0
    if m_avg > o_avg:
        events["magma"].append((dw["daily_avg_win"], "Beat Ocean's daily average", "beat team avg"))
    elif o_avg > m_avg:
        events["ocean"].append((dw["daily_avg_win"], "Beat Magma's daily average", "beat team avg"))
    elif by_team["magma"] and by_team["ocean"]:
        half = dw["daily_avg_win"] // 2
        events["magma"].append((half, "Tied daily average", "tied team avg"))
        events["ocean"].append((half, "Tied daily average", "tied team avg"))

    # 2. Daily Top 3
    top3 = _daily_top3_awards(day_scores, member_team, dw["daily_top3"])
    for k in ("magma", "ocean"):
        pts, places = top3[k]
        if pts > 0:
            label = _format_top3_label(places)
            events[k].append((pts, label, label.lower()))

    # 3. Perfect 100s, 950+/1000 games, and fumbles
    for k in ("magma", "ocean"):
        count_100 = 0
        count_950 = 0
        count_1000 = 0
        fumble_names = []
        for s in by_team[k]:
            rounds = json.loads(s["round_scores"])
            count_100 += sum(1 for r in rounds if r == 100)
            if s["final_score"] == 1000:
                count_1000 += 1
            elif s["final_score"] >= 950:
                count_950 += 1
            if ach.is_fumble(rounds)[0]:
                fumble_names.append(s["username"])

        if count_100:
            pts = count_100 * dw["perfect_round"]
            noun = "perfect 100" if count_100 == 1 else "perfect 100s"
            short = f"{count_100} perfect" + ("s" if count_100 > 1 else "")
            events[k].append((pts, f"{count_100} {noun}", short))

        big_pts = count_950 * dw["score_950"] + count_1000 * dw["score_1000"]
        if big_pts:
            big_total = count_950 + count_1000
            if count_1000 and count_950:
                desc = f"{count_1000} perfect 1000 & {count_950} of 950+"
                short = f"{big_total} huge games"
            elif count_1000:
                desc = f"{count_1000} perfect 1000" + ("s" if count_1000 > 1 else "")
                short = desc
            else:
                desc = f"{count_950} game" + ("s" if count_950 > 1 else "") + " of 950+"
                short = f"{count_950}× 950+"
            events[k].append((big_pts, desc, short))

        if fumble_names:
            f_pts = len(fumble_names) * dw["fumble"]
            names_str = ", ".join(fumble_names)
            noun = "fumble" if len(fumble_names) == 1 else "fumbles"
            events[k].append((f_pts, f"{len(fumble_names)} {noun} ({names_str})", f"{len(fumble_names)} {noun}"))

    # 4. Daily Bungus (worst score of the day)
    if day_scores:
        min_score = min(s["final_score"] for s in day_scores)
        worst = [s for s in day_scores if s["final_score"] == min_score]
        has_m = any(member_team[s["discord_id"]] == "magma" for s in worst)
        has_o = any(member_team[s["discord_id"]] == "ocean" for s in worst)
        b_m, b_o, _ = _score_single_offender(has_m, has_o, dw["daily_bungus"])
        for k, pts in (("magma", b_m), ("ocean", b_o)):
            if pts < 0:
                names = ", ".join(s["username"] for s in worst if member_team[s["discord_id"]] == k)
                events[k].append((pts, f"Worst score of the day ({names} {min_score})", f"worst game ({min_score})"))

    return {
        "game_date": game_date,
        "teams": {
            k: {
                "played": len(by_team[k]),
                "roster_size": len(members[k]),
                "avg": avgs[k],
                "total": sum(e[0] for e in events[k]),
                "events": events[k],
            }
            for k in ("magma", "ocean")
        },
    }


async def compute_team_battle(iso_year: int, iso_week: int, include_bonuses: bool = True) -> Optional[dict]:
    """Compute daily play-by-play points and (when include_bonuses=True) final weekly bonuses."""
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

    team_scores = {"magma": [], "ocean": []}
    by_date: dict[str, list] = {}
    for row in week_scores:
        tk = member_team.get(row["discord_id"])
        if tk:
            team_scores[tk].append(row)
            by_date.setdefault(row["game_date"], []).append(row)

    days = [
        _compute_day_breakdown(d, by_date[d], members, member_team)
        for d in sorted(by_date)
    ]

    running_points = {
        k: sum(day["teams"][k]["total"] for day in days)
        for k in ("magma", "ocean")
    }

    all_team_scores = team_scores["magma"] + team_scores["ocean"]
    total_games = len(all_team_scores)
    game_avg = {
        k: (sum(s["final_score"] for s in team_scores[k]) / len(team_scores[k])) if team_scores[k] else 0.0
        for k in ("magma", "ocean")
    }

    ww = TEAM_WEEKLY_WEIGHTS
    high_game = {
        k: max(team_scores[k], key=lambda s: s["final_score"], default=None)
        for k in ("magma", "ocean")
    }
    clutch_r5 = {}
    for k in ("magma", "ocean"):
        r5 = [json.loads(s["round_scores"])[4] for s in team_scores[k]]
        clutch_r5[k] = (sum(r5) / len(r5)) if r5 else 0.0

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
                {"username": s["username"], "team": member_team[s["discord_id"]], "round": r_idx, "game_date": s["game_date"]}
                for s, r_idx in worst_rounds
            ],
        }

    if total_games == 0:
        zero = (0, 0, "none")
        pts_avg = pts_high = pts_r5 = pts_bungus = pts_bud = zero
    else:
        pts_avg = _score_positive(game_avg["magma"], game_avg["ocean"], ww["team_avg"])
        m_hi = high_game["magma"]["final_score"] if high_game["magma"] else 0
        o_hi = high_game["ocean"]["final_score"] if high_game["ocean"] else 0
        pts_high = _score_positive(m_hi, o_hi, ww["high_game"])
        pts_r5 = _score_positive(clutch_r5["magma"], clutch_r5["ocean"], ww["clutch_r5"])
        pts_bungus = _score_single_offender(has_bungus["magma"], has_bungus["ocean"], ww["weekly_bungus"])
        pts_bud = _score_single_offender(has_lost_bud["magma"], has_lost_bud["ocean"], ww["lost_bud"])

    bonuses = [
        {
            "key": "team_avg", "emoji": "🏆", "label": "Best week avg", "weight": ww["team_avg"],
            "magma_val": game_avg["magma"], "ocean_val": game_avg["ocean"],
            "magma_pts": pts_avg[0], "ocean_pts": pts_avg[1], "outcome": pts_avg[2],
        },
        {
            "key": "high_game", "emoji": "⚡", "label": "Best game", "weight": ww["high_game"],
            "magma_holder": high_game["magma"], "ocean_holder": high_game["ocean"],
            "magma_pts": pts_high[0], "ocean_pts": pts_high[1], "outcome": pts_high[2],
        },
        {
            "key": "clutch_r5", "emoji": "🎯", "label": "Best Round 5 avg", "weight": ww["clutch_r5"],
            "magma_val": clutch_r5["magma"], "ocean_val": clutch_r5["ocean"],
            "magma_pts": pts_r5[0], "ocean_pts": pts_r5[1], "outcome": pts_r5[2],
        },
        {
            "key": "weekly_bungus", "emoji": "💩", "label": "Worst game", "weight": ww["weekly_bungus"],
            "detail": bungus_info,
            "magma_pts": pts_bungus[0], "ocean_pts": pts_bungus[1], "outcome": pts_bungus[2],
        },
        {
            "key": "lost_bud", "emoji": "🪓", "label": "Worst round", "weight": ww["lost_bud"],
            "detail": lost_bud_info,
            "magma_pts": pts_bud[0], "ocean_pts": pts_bud[1], "outcome": pts_bud[2],
        },
    ]
    bonus_points = (
        {k: sum(b[f"{k}_pts"] for b in bonuses) for k in ("magma", "ocean")}
        if include_bonuses
        else {"magma": 0, "ocean": 0}
    )
    magma_points = running_points["magma"] + bonus_points["magma"]
    ocean_points = running_points["ocean"] + bonus_points["ocean"]

    winner = None
    tiebreaker_used = False
    if total_games > 0:
        if magma_points > ocean_points:
            winner = "magma"
        elif ocean_points > magma_points:
            winner = "ocean"
        elif abs(game_avg["magma"] - game_avg["ocean"]) >= 1e-9:
            winner = "magma" if game_avg["magma"] > game_avg["ocean"] else "ocean"
            tiebreaker_used = True

    return {
        "iso_year": iso_year,
        "iso_week": iso_week,
        "members": members,
        "days": days,
        "bonuses": bonuses,
        "running_points": running_points,
        "bonus_points": bonus_points,
        "magma_points": magma_points,
        "ocean_points": ocean_points,
        "winner": winner,
        "tiebreaker_used": tiebreaker_used,
        "total_games": total_games,
    }


async def get_daily_team_battle(game_date: str) -> Optional[dict]:
    """Return the full week battle and specific day breakdown for a given game_date."""
    if not is_team_battle_active():
        return None
    iso_year, iso_week, _ = date.fromisoformat(game_date).isocalendar()
    battle = await compute_team_battle(iso_year, iso_week, include_bonuses=False)
    if battle is None:
        return None
    day = next((d for d in battle["days"] if d["game_date"] == game_date), None)
    return {"iso_year": iso_year, "iso_week": iso_week, "game_date": game_date, "battle": battle, "day": day}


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
