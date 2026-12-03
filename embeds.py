"""
Discord embed builders for MapTapper 3000.
All leaderboards and summaries are built here.
"""

import json
from datetime import date
import discord
from discord.utils import escape_markdown
from config import EMBED_COLOR, MAPTAP_URL, TEAMS
from database import _iso_week_date_range, _row_discord_id, compute_daily_highlights, compute_period_highlights


MEDAL = {1: "🥇", 2: "🥈", 3: "🥉"}

FIELD_VALUE_LIMIT = 1024
ALL_TIME_ROW_LIMIT = 15


def _medal(rank: int) -> str:
    return MEDAL.get(rank, f"**{rank}.**")


def _tagged_name(
    username: str,
    discord_id: str | None = None,
    team_map: dict[str, str] | None = None,
) -> str:
    escaped = escape_markdown(username)
    if team_map and discord_id and discord_id in team_map:
        return f"{TEAMS[team_map[discord_id]]['emoji']} {escaped}"
    return escaped


def _add_list_field(embed: discord.Embed, name: str, lines: list[str]):
    # Discord rejects field values over 1024 chars, so long lists spill into unnamed continuation fields.
    chunk: list[str] = []
    for line in lines:
        if chunk and len("\n".join(chunk + [line])) > FIELD_VALUE_LIMIT:
            embed.add_field(name=name, value="\n".join(chunk), inline=False)
            name, chunk = "\u200b", []
        chunk.append(line[:FIELD_VALUE_LIMIT])
    if chunk:
        embed.add_field(name=name, value="\n".join(chunk), inline=False)


def _all_time_lines(rows: list) -> list[str]:
    lines = [
        f"{_medal(i)} **{row['username']}** — {row['best_score']} best"
        f"  |  {row['avg_score']:.0f} avg  |  {row['games_played']} games"
        for i, row in enumerate(rows[:ALL_TIME_ROW_LIMIT], 1)
    ]
    if len(rows) > ALL_TIME_ROW_LIMIT:
        lines.append(f"*…and {len(rows) - ALL_TIME_ROW_LIMIT} more*")
    return lines


def daily_leaderboard_embed(
    game_date: str,
    scores: list,
    team_map: dict[str, str] | None = None,
) -> discord.Embed:
    day = date.fromisoformat(game_date)
    embed = discord.Embed(
        title=f"📍 MapTap Daily — {day.strftime('%A, %b %-d')}",
        color=EMBED_COLOR,
        url=MAPTAP_URL,
    )

    if not scores:
        embed.description = f"Play today's game at [maptap.gg]({MAPTAP_URL})"
        embed.add_field(name="No scores posted yet", value="Be the first!", inline=False)
        return embed

    lines = []
    for i, row in enumerate(scores, 1):
        rounds = " · ".join(str(r) for r in json.loads(row["round_scores"]))
        name = _tagged_name(row["username"], _row_discord_id(row), team_map)
        lines.append(f"{MEDAL.get(i, f'{i}.')} {name} — **{row['final_score']}**  ·  {rounds}")
    _add_list_field(embed, "Leaderboard", lines)

    h = compute_daily_highlights(scores)
    numbers = [
        f"Group avg **{h['group_avg']:.0f}** · {h['player_count']} players · "
        f"Hardest round: R{h['hardest_round']} (avg {h['hardest_round_avg']:.0f})"
    ]
    if h["shot"]:
        s = h["shot"]
        shot_name = _tagged_name(s["username"], s.get("discord_id"), team_map)
        numbers.append(
            f"🎯 Shot of the day: **{shot_name}** — {s['score']} on R{s['round']}, "
            f"group avg {s['group_avg']:.0f} (+{s['value']:.0f})"
        )
    if h["whiff"]:
        w = h["whiff"]
        whiff_name = _tagged_name(w["username"], w.get("discord_id"), team_map)
        numbers.append(
            f"🫠 Whiff of the day: **{whiff_name}** — {w['score']} on R{w['round']} "
            f"(−{w['cost']} pts)"
        )
    embed.add_field(name="📊 The Day in Numbers", value="\n".join(numbers), inline=False)
    return embed


def _period_numbers_lines(h: dict, unit: str, team_map: dict[str, str] | None = None) -> list[str]:
    hd = date.fromisoformat(h["hardest_day"]["game_date"])
    hg = h["high_game"]
    hg_d = date.fromisoformat(hg["game_date"])
    hg_name = _tagged_name(hg["username"], hg.get("discord_id"), team_map)
    lines = [
        f"Group avg **{h['group_avg']:.0f}** · Hardest day: {hd.strftime('%a, %b %-d')} (avg {h['hardest_day']['avg']:.0f})",
        f"⚡ High game of the {unit}: **{hg_name}** — **{hg['score']}** ({hg_d.strftime('%a, %b %-d')})",
    ]
    if h["shot"]:
        s = h["shot"]
        sd = date.fromisoformat(s["game_date"])
        shot_name = _tagged_name(s["username"], s.get("discord_id"), team_map)
        lines.append(
            f"🎯 Shot of the {unit}: **{shot_name}** — {s['score']} on R{s['round']}, "
            f"group avg {s['group_avg']:.0f} (+{s['value']:.0f}, {sd.strftime('%b %-d')})"
        )
    if h["whiff"]:
        w = h["whiff"]
        wd = date.fromisoformat(w["game_date"])
        whiff_name = _tagged_name(w["username"], w.get("discord_id"), team_map)
        lines.append(
            f"🫠 Whiff of the {unit}: **{whiff_name}** — {w['score']} on R{w['round']} "
            f"(−{w['cost']} pts, {wd.strftime('%b %-d')})"
        )
    return lines


def weekly_leaderboard_embed(
    iso_year: int,
    iso_week: int,
    weekly_data: list,
    bungus: dict | None = None,
    week_scores: list | None = None,
    team_map: dict[str, str] | None = None,
) -> discord.Embed:
    start_str, end_str = _iso_week_date_range(iso_year, iso_week)
    start_d, end_d = date.fromisoformat(start_str), date.fromisoformat(end_str)
    embed = discord.Embed(
        title=f"📅 Weekly Recap — {start_d.strftime('%b %-d')} – {end_d.strftime('%b %-d')} (Week {iso_week})",
        color=EMBED_COLOR,
        url=MAPTAP_URL,
    )
    embed.description = (
        "Drop 2 lowest scores (including missed days), average the remaining 5.\n"
        f"Play at [maptap.gg]({MAPTAP_URL})"
    )

    active = [d for d in weekly_data if d["weekly_score"] > 0]
    if not active:
        embed.add_field(name="No scores this week", value="​", inline=False)
        return embed

    by_avg = sorted(active, key=lambda x: x["weekly_avg"], reverse=True)
    avg_lines = [
        f"{MEDAL.get(i, f'{i}.')} {_tagged_name(d['username'], d.get('discord_id'), team_map)} — **{d['weekly_avg']:.1f}**"
        f"  ·  {d['best_score']} best  ·  {d['games_played']}/7 days"
        for i, d in enumerate(by_avg, 1)
    ]
    _add_list_field(embed, "🏅 Standings (Drop-2 Average)", avg_lines)

    h = compute_period_highlights(week_scores or [])
    if h:
        embed.add_field(
            name="📊 The Week in Numbers",
            value="\n".join(_period_numbers_lines(h, "week", team_map)),
            inline=False,
        )

    if bungus:
        game_date = date.fromisoformat(bungus["game_date"])
        bungus_name = _tagged_name(bungus["username"], bungus.get("discord_id"), team_map)
        embed.add_field(
            name="💩 Bungus Jones",
            value=f"**{bungus_name}** — **{bungus['worst_score']}** ({game_date.strftime('%a, %b %-d')})",
            inline=False,
        )

    return embed


def monthly_leaderboard_embed(
    year: int,
    month: int,
    monthly_data: list,
    month_scores: list | None = None,
) -> discord.Embed:
    from calendar import month_name, monthrange
    days_in_month = monthrange(year, month)[1]
    embed = discord.Embed(
        title=f"🗓️ Monthly Recap — {month_name[month]} {year}",
        color=EMBED_COLOR,
        url=MAPTAP_URL,
    )
    embed.description = (
        "Drop 8 lowest scores (including missed days), average the remaining.\n"
        f"Play at [maptap.gg]({MAPTAP_URL})"
    )

    if not monthly_data:
        embed.add_field(name="No scores this month", value="​", inline=False)
        return embed

    by_avg = sorted(monthly_data, key=lambda x: x["monthly_avg"], reverse=True)
    avg_lines = [
        f"{MEDAL.get(i, f'{i}.')} {escape_markdown(d['username'])} — **{d['monthly_avg']:.1f}**"
        f"  ·  {d['best_score']} best  ·  {d['games_played']}/{days_in_month} days"
        for i, d in enumerate(by_avg, 1)
    ]
    _add_list_field(embed, "🏅 Standings (Drop-8 Average)", avg_lines)

    h = compute_period_highlights(month_scores or [])
    if h:
        embed.add_field(name="📊 The Month in Numbers", value="\n".join(_period_numbers_lines(h, "month")), inline=False)

    return embed


def all_time_leaderboard_embed(rows: list) -> discord.Embed:
    embed = discord.Embed(
        title="🌍 All-Time Leaderboard",
        description="Ranked by best single score.",
        color=EMBED_COLOR,
        url=MAPTAP_URL,
    )

    if not rows:
        embed.add_field(name="No scores yet", value="​", inline=False)
        return embed

    _add_list_field(embed, "Rankings", _all_time_lines(rows))
    return embed


def shakeup_embed(mover_name: str, old_top3: list, new_top3: list, all_rows: list) -> discord.Embed:
    old_names = [n for n, _ in old_top3]
    new_names = [n for n, _ in new_top3]

    new_rank = new_names.index(mover_name) + 1 if mover_name in new_names else 1
    was_in_top3 = mover_name in old_names

    if new_rank == 1:
        verb = "moves to #1"
    elif was_in_top3:
        verb = f"moves up to #{new_rank}"
    else:
        verb = f"crashes into the top 3 at #{new_rank}"

    bumped_off = [n for n in old_names if n not in new_names]
    dropped_within = [n for n in new_names
                      if n in old_names and n != mover_name
                      and new_names.index(n) > old_names.index(n)]

    if new_rank == 1 and old_names and old_names[0] != mover_name:
        suffix = f" **{old_names[0]}** has been dethroned."
    elif bumped_off:
        suffix = f" **{bumped_off[0]}** has been removed from the podium."
    elif dropped_within:
        suffix = f" **{dropped_within[0]}** has been reminded of their place."
    else:
        suffix = ""

    message = f"🥊 **{mover_name}** {verb} all time.{suffix}"

    embed = discord.Embed(
        title="🌍 All-Time Leaderboard",
        description=message,
        color=EMBED_COLOR,
        url=MAPTAP_URL,
    )
    _add_list_field(embed, "Ranked by best single score", _all_time_lines(all_rows))
    return embed


def shame_board_embed(mover_name: str, old_bottom3: list, new_bottom3: list, bottom_rows: list) -> discord.Embed:
    old_names = [n for n, _ in old_bottom3]
    new_names = [n for n, _ in new_bottom3]

    new_rank = new_names.index(mover_name) + 1 if mover_name in new_names else None
    was_in_bottom3 = mover_name in old_names

    if new_rank == 1:
        if was_in_bottom3:
            message = f"💀 **{mover_name}** somehow found a new low. Incredible."
        else:
            message = f"💀 **{mover_name}** has claimed the worst score in recorded history."
    elif new_rank:
        if was_in_bottom3:
            message = f"💀 **{mover_name}** digs deeper into the shame board at #{new_rank}."
        else:
            message = f"💀 **{mover_name}** crashes into the shame board at #{new_rank}."
    else:
        message = f"💀 **{mover_name}** has shaken up the shame board."

    bumped_off = [n for n in old_names if n not in new_names]
    if bumped_off:
        message += f" **{bumped_off[0]}** has been mercifully removed from the dishonor roll."

    lines = []
    for i, row in enumerate(bottom_rows, 1):
        lines.append(
            f"💀 **{row['username']}** — {row['worst_score']} worst"
            f"  |  {row['avg_score']:.0f} avg  |  {row['games_played']} games"
        )

    embed = discord.Embed(
        title="🗑️ All-Time Shame Board",
        description=message,
        color=0xE74C3C,
        url=MAPTAP_URL,
    )
    _add_list_field(embed, "Personal worst scores", lines)
    return embed


def handicap_leaderboard_embed(entries: list) -> discord.Embed:
    embed = discord.Embed(
        title="♿ Handicap Leaderboard",
        description="Adjusted score = your score + (group avg − your 30-day avg). Levels the playing field.",
        color=EMBED_COLOR,
    )

    if not entries:
        embed.add_field(name="Not enough data yet", value="Need at least a few days of scores.", inline=False)
        return embed

    lines = []
    for i, e in enumerate(entries, 1):
        delta = e["adjusted"] - e["raw"]
        delta_str = f"+{delta:.0f}" if delta >= 0 else f"{delta:.0f}"
        lines.append(
            f"{_medal(i)} **{e['username']}** — {e['adjusted']:.0f} adj "
            f"*(raw {e['raw']}, handicap {delta_str})*"
        )

    _add_list_field(embed, "Rankings", lines)
    return embed


def player_stats_embed(username: str, stats: dict, show_team_record: bool = True) -> discord.Embed:
    embed = discord.Embed(
        title=f"📊 Stats — {username}",
        color=EMBED_COLOR,
    )
    embed.add_field(name="Games Played", value=str(stats.get("games_played", 0)), inline=True)
    embed.add_field(name="All-Time Total", value=f"{stats.get('total_score', 0):,}", inline=True)
    embed.add_field(name="Personal Best", value=str(stats.get("best_score", "—")), inline=True)
    embed.add_field(name="All-Time Avg", value=f"{stats.get('avg_score', 0):.1f}", inline=True)
    embed.add_field(name="30-Day Avg", value=f"{stats.get('rolling_avg', 0):.1f}", inline=True)
    embed.add_field(name="Current Streak", value=f"{stats.get('streak', 0)} days", inline=True)
    embed.add_field(name="🦃 Turkeys", value=str(stats.get("turkeys", 0)), inline=True)
    embed.add_field(name="🎯 Perfect Scores", value=str(stats.get("perfect_scores", 0)), inline=True)
    embed.add_field(name="💯 Perfect Rounds", value=str(stats.get("perfect_rounds", 0)), inline=True)
    embed.add_field(name="🫗 Fumbles", value=str(stats.get("fumbles", 0)), inline=True)
    embed.add_field(name="🇰🇿 Nice", value=str(stats.get("nice_count", 0)), inline=True)
    if show_team_record:
        wins = stats.get("team_wins", 0)
        losses = stats.get("team_losses", 0)
        ties = stats.get("team_ties", 0)
        record = f"{wins}W – {losses}L" + (f" – {ties}T" if ties else "")
        embed.add_field(name="⚔️ Team Record", value=record, inline=True)
    return embed


def achievements_embed(username: str, achievements: list) -> discord.Embed:
    embed = discord.Embed(
        title=f"🏆 Achievements — {username}",
        color=EMBED_COLOR,
    )

    ACHIEVEMENT_LABELS = {
        "perfect_score": "🎯 Perfect Score (1000)",
        "turkey": "🦃 The Turkey (3× 100 in one game)",
        "fumble": "🏈 Fumble",
        "twinsies": "👯 Twinsies",
        "lost_bud": "🗺️ I Think Yer Fuckin' Lost Bud",
        "most_improved": "📈 Most Improved",
        "get_a_life": "🤪 Get a Life",
        "mia": "🫧 MIA",
        "sixty_nine": "🇰🇿 Very Nice (69)",
        "team_champion": "🏆 Team Champion",
    }

    if not achievements:
        embed.description = "No achievements yet. Get out there and play!"
        return embed

    # Group by type
    by_type: dict[str, list] = {}
    for a in achievements:
        t = a["achievement_type"]
        # Normalize milestone types
        if t.startswith("score_milestone_"):
            t = "score_milestone"
        elif t.startswith("perfect_round_milestone_"):
            t = "perfect_round_milestone"
        by_type.setdefault(t, []).append(a)

    lines = []
    for achievement_type, entries in by_type.items():
        label = ACHIEVEMENT_LABELS.get(achievement_type)
        if not label:
            if achievement_type == "score_milestone":
                label = "🏆 Score Milestone"
            elif achievement_type == "perfect_round_milestone":
                label = "💯 Perfect Round Milestone"
            else:
                label = achievement_type.replace("_", " ").title()
        lines.append(f"**{label}** × {len(entries)}")

    embed.description = "\n".join(lines)
    return embed


def daily_achievements_field(achievements: list) -> list[tuple[str, str]]:
    """Returns list of (name, value) field tuples for daily achievements."""
    fields = []
    for a in achievements:
        t = a["type"]
        m = a.get("metadata", {})
        if t == "twinsies":
            players_str = " & ".join(f"**{n}**" for n in a["players"])
            fields.append((
                "👯 Twinsies",
                f"{players_str} both scored **{m['score']}**. Suspicious."
            ))
    return fields


def weekly_achievements_fields(
    achievements: list,
    team_map: dict[str, str] | None = None,
) -> list[tuple[str, str]]:
    fields = []
    for a in achievements:
        if a["type"] == "lost_bud":
            m = a["metadata"]
            name = _tagged_name(a["username"], a.get("discord_id"), team_map)
            fields.append((
                "🗺️ I Think Yer Fuckin' Lost Bud",
                f"**{name}** scored **{m['score']}** on round {m['round']} "
                f"({m['date']}) — the worst single guess all week."
            ))
    return fields


def _fmt_pts(pts: int) -> str:
    if pts > 0:
        return f"+{pts:,}"
    if pts < 0:
        return f"−{abs(pts):,}"
    return "0"


def _bonus_detail(b: dict) -> str:
    key = b["key"]
    outcome = b["outcome"]
    if key in ("team_avg", "clutch_r5"):
        m_v, o_v = b["magma_val"], b["ocean_val"]
        return f"{o_v:.1f} vs {m_v:.1f}" if outcome == "ocean" else f"{m_v:.1f} vs {o_v:.1f}"
    if key == "high_game":
        if outcome in ("magma", "ocean"):
            h = b[f"{outcome}_holder"]
            return f"{escape_markdown(h['username'])} {h['final_score']}"
        h = b.get("magma_holder")
        return str(h["final_score"]) if h else ""
    detail = b.get("detail")
    if not detail or not detail.get("holders"):
        return ""
    return ", ".join(
        f"{escape_markdown(h['username'])} {detail['score']} {date.fromisoformat(h['game_date']).strftime('%a')}"
        for h in detail["holders"]
    )


def _bonus_lines(bonuses: list[dict], is_final: bool = True) -> list[str]:
    lines = []
    for b in bonuses:
        outcome = b["outcome"]
        if outcome == "none":
            lines.append(f"{b['emoji']} {b['label']} ({_fmt_pts(b['weight'])}) — No games yet")
            continue
        detail = _bonus_detail(b)
        detail_str = f" ({detail})" if detail else ""
        if not is_final:
            if outcome == "tie":
                status = "Tied"
            else:
                emoji = TEAMS[outcome]["emoji"]
                status = f"{emoji} holds" if b["weight"] < 0 else f"{emoji} leads"
            lines.append(f"{b['emoji']} **{b['label']} ({_fmt_pts(b['weight'])}):** {status}{detail_str}")
        elif outcome == "tie":
            lines.append(f"**{_fmt_pts(b['magma_pts'])} each** — {b['label']}{detail_str}")
        else:
            emoji = TEAMS[outcome]["emoji"]
            pts = b[f"{outcome}_pts"]
            lines.append(f"**{_fmt_pts(pts)} to {emoji}** — {b['label']}{detail_str}")
    if not is_final and bonuses:
        lines.append("*Still up for grabs — only added to the score once the week ends.*")
    return lines


def daily_team_battle_embed(game_date: str, battle: dict, day: dict | None) -> discord.Embed:
    day_name = date.fromisoformat(game_date).strftime("%A")
    m_pts = battle["magma_points"]
    o_pts = battle["ocean_points"]

    embed = discord.Embed(
        title=f"⚔️ Week {battle['iso_week']} Team Battle",
        description=f"Score: 🌋 Magma **{m_pts:,}** · 🌊 Ocean **{o_pts:,}**",
        color=TEAMS[battle["winner"]]["color"] if battle["winner"] else EMBED_COLOR,
        url=MAPTAP_URL,
    )

    for key in ("magma", "ocean"):
        info = TEAMS[key]
        if day is None:
            value = "No games posted."
        else:
            t = day["teams"][key]
            avg_str = f" · Average: {t['avg']:.1f}" if t["avg"] is not None else ""
            lines = [f"{t['played']} of {t['roster_size']} played{avg_str}"]
            if t["events"]:
                for pts, desc, _ in t["events"]:
                    lines.append(f"{_fmt_pts(pts)} — {desc}")
            else:
                lines.append("No points earned or lost")
            lines.append(f"**{day_name} total: {_fmt_pts(t['total'])}**")
            value = "\n".join(lines)
        embed.add_field(name=f"{info['emoji']} {info['name']} — {day_name}", value=value, inline=False)

    embed.add_field(
        name="🏆 Weekly Bonuses (Current Standings)",
        value="\n".join(_bonus_lines(battle["bonuses"], is_final=False)),
        inline=False,
    )
    return embed


def team_battle_embed(
    iso_year: int,
    iso_week: int,
    battle: dict | None,
    is_final: bool = True,
) -> discord.Embed:
    start_str, end_str = _iso_week_date_range(iso_year, iso_week)
    start_d, end_d = date.fromisoformat(start_str), date.fromisoformat(end_str)
    span = f"{start_d.strftime('%b %-d')} – {end_d.strftime('%b %-d')}"

    if battle is None:
        return discord.Embed(
            title=f"⚔️ Week {iso_week} Team Battle ({span})",
            description="No teams have been drafted for this week yet. Teams are snake-drafted every Monday at 7 AM MT.",
            color=EMBED_COLOR,
            url=MAPTAP_URL,
        )

    m_pts = battle["magma_points"]
    o_pts = battle["ocean_points"]
    winner = battle["winner"]

    if battle["total_games"] == 0:
        desc = "No games posted yet this week — first scores are on the clock!"
        color = EMBED_COLOR
    elif winner:
        w_info = TEAMS[winner]
        verb = "wins" if is_final else "leads"
        hi, lo = max(m_pts, o_pts), min(m_pts, o_pts)
        tb = " *(week avg tiebreaker)*" if battle["tiebreaker_used"] else ""
        desc = f"🏆 {w_info['emoji']} **{w_info['name']} {verb} {hi:,} to {lo:,}**{tb}"
        color = w_info["color"]
    else:
        desc = f"🤝 **Tied at {m_pts:,}!**"
        color = EMBED_COLOR

    title = (
        f"⚔️ Week {iso_week} Team Battle Results ({span})"
        if is_final
        else f"⚔️ Week {iso_week} Team Battle (Live)"
    )
    embed = discord.Embed(title=title, description=desc, color=color, url=MAPTAP_URL)

    for day in battle["days"]:
        d_obj = date.fromisoformat(day["game_date"])
        day_lines = []
        for key in ("magma", "ocean"):
            t = day["teams"][key]
            summary = ", ".join(f"{short} ({_fmt_pts(pts)})" for pts, _, short in t["events"]) or "no points"
            day_lines.append(f"{TEAMS[key]['emoji']} **{_fmt_pts(t['total'])}:** {summary}")
        _add_list_field(embed, f"📅 {d_obj.strftime('%A (%b %-d)')}", day_lines)

    if battle["bonuses"]:
        bonus_title = "🏆 Weekly Bonuses" if is_final else "🏆 Weekly Bonuses (Current Standings)"
        embed.add_field(
            name=bonus_title,
            value="\n".join(_bonus_lines(battle["bonuses"], is_final=is_final)),
            inline=False,
        )

    roster_lines = [
        f"{TEAMS[k]['emoji']} " + (", ".join(escape_markdown(m["username"]) for m in battle["members"][k]) or "—")
        for k in ("magma", "ocean")
    ]
    _add_list_field(embed, "👥 Rosters", roster_lines)
    return embed


def team_draft_embed(iso_year: int, iso_week: int, prev_week: int, roster: list) -> discord.Embed:
    start_str, end_str = _iso_week_date_range(iso_year, iso_week)
    start_d, end_d = date.fromisoformat(start_str), date.fromisoformat(end_str)
    embed = discord.Embed(
        title=f"🧢 Week {iso_week} Team Draft — {start_d.strftime('%b %-d')} – {end_d.strftime('%b %-d')}",
        description=(
            f"Snake-drafted from Week {prev_week} Drop-2 averages. "
            "Latecomers auto-join the smaller or underdog team when they post."
        ),
        color=EMBED_COLOR,
        url=MAPTAP_URL,
    )

    for key in ("magma", "ocean"):
        info = TEAMS[key]
        members = [r for r in roster if r["team_key"] == key]
        avg = sum(r["draft_avg"] for r in members) / len(members) if members else 0.0
        picks = " · ".join(
            f"#{r['draft_rank']} {escape_markdown(r['username'])} ({r['draft_avg']:.1f})"
            if r["draft_rank"] is not None
            else f"{escape_markdown(r['username'])}"
            for r in members
        )
        embed.add_field(
            name=f"{info['emoji']} {info['name']} (Draft Avg: {avg:.1f})",
            value=picks or "—",
            inline=False,
        )

    return embed


def team_rules_embed() -> discord.Embed:
    embed = discord.Embed(
        title="⚔️ Weekly Team Battles — How It Works",
        description=(
            "Every Monday through Sunday, the server splits into two balanced teams—"
            "🌋 **Team Magma** and 🌊 **Team Ocean**—to battle across weighted challenges "
            "alongside the normal individual leaderboards."
        ),
        color=EMBED_COLOR,
        url=MAPTAP_URL,
    )
    embed.add_field(
        name="🧢 Monday Snake Draft (7:00 AM MT)",
        value=(
            "• **Who's in:** Everyone who posted at least 1 score the prior week is eligible.\n"
            "• **Balanced draft:** Players are ranked by their prior week's Drop-2 average and snake-drafted "
            "(1→🌋, 2→🌊, 3→🌊, 4→🌋…) so both teams start even.\n"
            "• **Mid-week newcomers:** Didn't play last week? Your first score this week auto-drafts you onto the smaller or underdog team.\n"
            "• **Missed days don't tank team average:** Your team's weekly average only averages games actually played (no 0s added for skipped days)."
        ),
        inline=False,
    )
    embed.add_field(
        name="🎨 Team Colors, Badges & Daily Recaps",
        value=(
            "• **Discord chat & sidebar:** You'll get a **🌋 Team Magma** or **🌊 Team Ocean** role so your name appears in your team's color and sidebar group.\n"
            "• **Leaderboards:** Your 🌋 or 🌊 badge shows next to your name in Daily/Weekly recaps and `/leaderboard`.\n"
            "• **Daily play-by-play:** Every 7 AM MT Daily Recap posts a breakdown showing every point each team earned or lost yesterday."
        ),
        inline=False,
    )
    embed.add_field(
        name="⚡ Daily Points (Earned Every Day)",
        value=(
            "• 📅 **Beat the other team's daily average:** +500 (+250 each on a tie)\n"
            "• 🏅 **Daily Top 3 players:** +400 for 1st, +200 for 2nd, +100 for 3rd (ties split)\n"
            "• 💯 **Every perfect 100 round:** +100 each\n"
            "• 🔥 **950+ games:** +200 per 950–999 game (+500 for a 1000)\n"
            "• 💩 **Worst score of the day:** −150\n"
            "• 🤦 **Fumbles:** −200 each"
        ),
        inline=False,
    )
    embed.add_field(
        name="🏆 Weekly Bonuses (Awarded at Week's End)",
        value=(
            "• 🏆 **Best team average for the week:** +2,500\n"
            "• ⚡ **Highest single game of the week:** +1,500\n"
            "• 🎯 **Best Round 5 average:** +1,000\n"
            "• 💩 **Worst game of the week:** −500\n"
            "• 🪓 **Worst single round of the week:** −300\n"
            "*(Mid-week standings are shown as a preview, but points only count once the week ends! Ties split 50/50; overall ties break on weekly team average.)*"
        ),
        inline=False,
    )
    embed.add_field(
        name="🏅 Rewards & Commands",
        value=(
            "• **Prizes:** Winning teammates earn **🏆 Team Champion** and W–L credit in `/mystats`.\n"
            "• **Commands:** `/leaderboard` (**⚔️ Teams**) for the week's play-by-play · `/teamrules` to pull this up anytime."
        ),
        inline=False,
    )
    return embed


def monthly_achievements_fields(achievements: list) -> list[tuple[str, str]]:
    fields = []
    get_a_life_names = []
    mia_entries = []

    for a in achievements:
        m = a.get("metadata", {})
        if a["type"] == "most_improved":
            fields.append((
                "📈 Most Improved",
                f"**{a['username']}** — avg went from {m['prev_avg']:.1f} → {m['curr_avg']:.1f} "
                f"(+{m['improvement']:.1f} pts)"
            ))
        elif a["type"] == "get_a_life":
            get_a_life_names.append(a["username"])
        elif a["type"] == "mia":
            mia_entries.append((a["username"], m.get("games_played", "?")))

    if get_a_life_names:
        names_str = ", ".join(f"**{n}**" for n in get_a_life_names)
        fields.append((
            "🤪 Get a Life",
            f"{names_str} played every single day this month. Seek help."
        ))

    if mia_entries:
        mia_str = ", ".join(f"**{name}** ({games} games)" for name, games in mia_entries)
        fields.append(("🫧 MIA", mia_str))

    return fields


def immediate_achievement_embed(username: str, discord_id: str, achievement: dict) -> discord.Embed:
    t = achievement["type"]
    m = achievement.get("metadata", {})

    if t == "perfect_score":
        embed = discord.Embed(
            title="🎯 PERFECT SCORE",
            description=f"**{username}** just scored 1000. An absolute moment.",
            color=0xFFD700,
        )
    elif t == "turkey":
        embed = discord.Embed(
            title="🦃 THE TURKEY",
            description=f"**{username}** hit {m['perfect_rounds']} perfect 100s in one game. Gobble gobble.",
            color=EMBED_COLOR,
        )
    elif t == "score_milestone":
        milestone = m["milestone"]
        total = m["total"]
        embed = discord.Embed(
            title=f"🏆 {milestone:,} POINTS",
            description=f"**{username}** has crossed **{milestone:,}** cumulative points ({total:,} total). Legend.",
            color=0xFFD700,
        )
    elif t == "perfect_round_milestone":
        milestone = m["milestone"]
        embed = discord.Embed(
            title=f"💯 {milestone} PERFECT ROUNDS",
            description=f"**{username}** has now scored a perfect 100 on **{milestone}** individual rounds.",
            color=EMBED_COLOR,
        )
    elif t == "fumble":
        embed = discord.Embed(
            title="🏈 FUMBLE",
            description=f"**{username}** fumbled it. Round {m['worst_round']} score of **{m['worst_score']}** "
                        f"tanked what should have been a {m['projected']}. Got {m['actual']} instead.",
            color=0xE67E22,
        )
    elif t == "sixty_nine":
        rounds = m.get("rounds", [])
        if len(rounds) == 1:
            round_str = f"round {rounds[0]}"
        else:
            round_str = ", ".join(f"round {r}" for r in rounds[:-1]) + f" and round {rounds[-1]}"
        embed = discord.Embed(
            title="🇰🇿 VERY NICE!! I LIKE THIS!",
            description=f"**{username}** scored a 69 on {round_str}.",
            color=EMBED_COLOR,
        )
    elif t == "deja_vu":
        score = m["score"]
        embed = discord.Embed(
            title="🔁 DÉJÀ VU",
            description=f"**{username}** scored {score}. Again. Exactly {score}. Are you okay?",
            color=EMBED_COLOR,
        )
    else:
        embed = discord.Embed(title="Achievement Unlocked", description=f"**{username}**: {t}", color=EMBED_COLOR)

    return embed


def _maxg_forensic_reason(round_scores: list[int], final_score: int) -> str:
    r1, r2, r3, r4, r5 = round_scores
    reasons = [
        f"Round 4 ({r4}) and Round 5 ({r5}) weighted precision exceeds historical 3× multiplier baselines by +3.8σ "
        f"(expected: {final_score - 47}, actual: {final_score}). Score provisionally logged pending review.",
        f"Telemetry on this {final_score} submission (R1={r1}, R3={r3}, R5={r5}) triggered heuristic flag #409-B: "
        "suspiciously low mouse-pan entropy after Round 2. Score provisionally logged pending review.",
    ]

    perfect_idxs = [i + 1 for i, s in enumerate(round_scores) if s == 100]
    if perfect_idxs:
        reasons.insert(
            0,
            f"Round {perfect_idxs[0]} (100) paired with a {r4}/{r5} closing split yields a 0.0003% probability "
            "of not having Google Maps open on a second monitor. Score provisionally logged pending review.",
        )

    for i in range(4):
        if abs(round_scores[i] - round_scores[i + 1]) <= 1:
            reasons.insert(
                0,
                f"Consecutive rounds R{i + 1} ({round_scores[i]}) and R{i + 2} ({round_scores[i + 1]}) exhibit "
                "non-human coordinate clustering (p < 0.0004), matching a known StreetView zoom-script signature. "
                "Score provisionally logged pending review.",
            )
            break

    return reasons[final_score % len(reasons)]


def cheat_detected_embed(username: str, round_scores: list[int], final_score: int) -> discord.Embed:
    embed = discord.Embed(
        title="🚨 CHEATING DETECTED",
        description=f"Suspicious activity flagged on **{escape_markdown(username)}**'s **{final_score}** submission.",
        color=0xE74C3C,
        url=MAPTAP_URL,
    )
    embed.add_field(
        name="🔍 Forensic Finding",
        value=_maxg_forensic_reason(round_scores, final_score),
        inline=False,
    )
    confidence = f"99.{final_score % 9 + 1}%"
    embed.set_footer(text=f"Confidence: {confidence}")
    return embed
