import asyncio
import json
from datetime import date, datetime

import discord
from discord.ext import commands
import pytest

import cogs.leaderboard as leaderboard_mod
import cogs.scheduler as scheduler_mod
from cogs.scheduler import Scheduler
import config
import database as db
import embeds
import teams


class FakeChannel:
    def __init__(self):
        self.embeds = []
        self.guild = None

    async def send(self, embed=None, **_):
        self.embeds.append(embed)


class FakeBot:
    def __init__(self, channel):
        self.channel = channel

    def get_channel(self, _):
        return self.channel


def make_scheduler(channel) -> Scheduler:
    sched = Scheduler.__new__(Scheduler)
    sched.bot = FakeBot(channel)
    return sched


@pytest.fixture
def isolated_db(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", str(tmp_path / "test_teams.db"))
    asyncio.run(db.init_db())


def add_player(did: str, name: str) -> int:
    return asyncio.run(db.upsert_player(did, name))


def add_score(pid: int, game_date: str, rounds: list[int], final_score: int):
    assert asyncio.run(db.insert_score(pid, game_date, rounds, final_score))


def test_snake_draft_ordering_and_eligibility(isolated_db):
    # Week 47: 2026-11-16 .. 2026-11-22
    pids = [add_player(str(i), f"P{i}") for i in range(1, 7)]
    # P6 has 0 games so should be excluded
    scores = [950, 920, 900, 880, 850]
    for pid, sc in zip(pids[:5], scores):
        add_score(pid, "2026-11-16", [95, 95, 90, 90, 90], sc)

    roster = asyncio.run(teams.draft_weekly_teams(2026, 48, 2026, 47))
    by_name = {r["username"]: r["team_key"] for r in roster}

    assert "P6" not in by_name
    assert by_name == {
        "P1": "magma",
        "P2": "ocean",
        "P3": "ocean",
        "P4": "magma",
        "P5": "magma",
    }

    # Idempotent on second call
    roster2 = asyncio.run(teams.draft_weekly_teams(2026, 48, 2026, 47))
    assert len(roster2) == 5


def test_draft_skips_when_fewer_than_two_eligible(isolated_db):
    pid = add_player("1", "Solo")
    add_score(pid, "2026-11-16", [90, 90, 90, 90, 90], 900)
    roster = asyncio.run(teams.draft_weekly_teams(2026, 48, 2026, 47))
    assert roster == []


def test_latecomer_joins_smaller_or_underdog_team(isolated_db):
    # 3 players drafted: #1->magma, #2->ocean, #3->ocean (magma has 1, ocean has 2)
    p1 = add_player("1", "A")
    p2 = add_player("2", "B")
    p3 = add_player("3", "C")
    p4 = add_player("4", "Late1")
    p5 = add_player("5", "Late2")

    add_score(p1, "2026-11-16", [95, 95, 95, 95, 95], 950)
    add_score(p2, "2026-11-16", [90, 90, 90, 90, 90], 900)
    add_score(p3, "2026-11-16", [85, 85, 85, 85, 85], 850)
    asyncio.run(teams.draft_weekly_teams(2026, 48, 2026, 47))

    # Magma has 1 vs Ocean 2 -> Late1 joins magma
    assert asyncio.run(teams.assign_latecomer(2026, 48, p4)) == "magma"
    # Now 2 vs 2: magma draft_avg sum = 190 (only A=190, Late1=0), ocean sum = 180+170=350 -> Late2 joins magma
    assert asyncio.run(teams.assign_latecomer(2026, 48, p5)) == "magma"
    # Already drafted returns None
    assert asyncio.run(teams.assign_latecomer(2026, 48, p4)) is None


def test_team_battle_scoring_positives_negatives_and_ties(isolated_db):
    p1 = add_player("1", "MagmaAce")
    p2 = add_player("2", "OceanAce")
    p3 = add_player("3", "MagmaTwo")
    p4 = add_player("4", "OceanTwo")

    asyncio.run(db.save_weekly_team_roster(2026, 48, [
        {"player_id": p1, "team_key": "magma", "draft_rank": 1, "draft_avg": 200.0},
        {"player_id": p3, "team_key": "magma", "draft_rank": 4, "draft_avg": 150.0},
        {"player_id": p2, "team_key": "ocean", "draft_rank": 2, "draft_avg": 190.0},
        {"player_id": p4, "team_key": "ocean", "draft_rank": 3, "draft_avg": 180.0},
    ]))

    empty_battle = asyncio.run(teams.compute_team_battle(2026, 48))
    assert empty_battle["magma_points"] == 0
    assert empty_battle["ocean_points"] == 0
    assert empty_battle["winner"] is None

    # Monday 2026-11-23:
    # MagmaAce: 980 (3x100, 950+, #1) | MagmaTwo: 730 (4x100, fumble, #3, worst round 10)
    # OceanAce: 940 (#2)              | OceanTwo: 700 (worst game of day & week)
    add_score(p1, "2026-11-23", [100, 90, 95, 100, 100], 980)
    add_score(p3, "2026-11-23", [100, 100, 100, 100, 10], 730)
    add_score(p2, "2026-11-23", [95, 95, 92, 94, 95], 940)
    add_score(p4, "2026-11-23", [80, 80, 75, 80, 50], 700)

    battle = asyncio.run(teams.compute_team_battle(2026, 48))
    assert battle["running_points"]["magma"] == 1700   # 500 avg + 500 top3 (#1,#3) + 700 100s + 200 950+ - 200 fumble
    assert battle["running_points"]["ocean"] == 50     # 200 top3 (#2) - 150 daily bungus
    bonuses = {b["key"]: b for b in battle["bonuses"]}
    assert bonuses["team_avg"]["magma_pts"] == 2500
    assert bonuses["high_game"]["magma_pts"] == 1500
    assert bonuses["clutch_r5"]["ocean_pts"] == 1000
    assert bonuses["weekly_bungus"]["ocean_pts"] == -500
    assert bonuses["lost_bud"]["magma_pts"] == -300

    assert battle["magma_points"] == 5400
    assert battle["ocean_points"] == 550
    assert battle["winner"] == "magma"

    embed = embeds.team_battle_embed(2026, 48, battle, is_final=True)
    assert "Team Magma wins 5,400 to 550" in embed.description
    field_names = [f.name for f in embed.fields]
    assert "📅 Monday (Nov 23)" in field_names
    assert "🏆 Weekly Bonuses" in field_names
    assert "👥 Rosters" in field_names

    # Mid-week live view excludes weekly bonuses from points, but previews (Current Standings)
    live_battle = asyncio.run(teams.compute_team_battle(2026, 48, include_bonuses=False))
    assert live_battle["magma_points"] == 1700
    assert live_battle["ocean_points"] == 50
    live_embed = embeds.team_battle_embed(2026, 48, live_battle, is_final=False)
    live_fields = {f.name: f.value for f in live_embed.fields}
    assert "🏆 Weekly Bonuses (Current Standings)" in live_fields
    assert "only added to the score once the week ends" in live_fields["🏆 Weekly Bonuses (Current Standings)"]


def test_inactive_teammate_and_tie_splitting(isolated_db):
    p1 = add_player("1", "M1")
    p2 = add_player("2", "O1")
    p3 = add_player("3", "M_Inactive")
    asyncio.run(db.save_weekly_team_roster(2026, 48, [
        {"player_id": p1, "team_key": "magma", "draft_rank": 1, "draft_avg": 180.0},
        {"player_id": p3, "team_key": "magma", "draft_rank": 3, "draft_avg": 170.0},
        {"player_id": p2, "team_key": "ocean", "draft_rank": 2, "draft_avg": 180.0},
    ]))
    # M1 and O1 tie at 730 on the same day -> Top-3 #1 split (400+200)/2=300 each, daily bungus split -75 each
    add_score(p1, "2026-11-23", [100, 100, 100, 100, 10], 730)
    add_score(p2, "2026-11-23", [100, 100, 100, 100, 10], 730)

    battle = asyncio.run(teams.compute_team_battle(2026, 48))
    bonuses = {b["key"]: b for b in battle["bonuses"]}
    # M_Inactive played 0 games, so Magma's team avg is still 730.0 (not 365.0!) -> ties Ocean at 730.0
    assert bonuses["team_avg"]["magma_val"] == 730.0
    assert bonuses["team_avg"]["magma_pts"] == 1250
    assert bonuses["team_avg"]["ocean_pts"] == 1250
    assert bonuses["weekly_bungus"]["magma_pts"] == -250
    assert bonuses["weekly_bungus"]["ocean_pts"] == -250
    assert bonuses["lost_bud"]["magma_pts"] == -150
    assert bonuses["lost_bud"]["ocean_pts"] == -150

    day_m = battle["days"][0]["teams"]["magma"]
    day_o = battle["days"][0]["teams"]["ocean"]
    assert day_m["total"] == day_o["total"] == 250 + 300 + 400 - 200 - 75  # 675

    # Next day, M1 scores 900 while M_Inactive still hasn't played -> Magma avg becomes (730+900)/2 = 815.0
    add_score(p1, "2026-11-24", [90, 90, 90, 90, 90], 900)
    battle2 = asyncio.run(teams.compute_team_battle(2026, 48))
    bonuses2 = {b["key"]: b for b in battle2["bonuses"]}
    assert bonuses2["team_avg"]["magma_val"] == 815.0
    assert bonuses2["team_avg"]["magma_pts"] == 2500


def test_launch_gate_and_first_draft_rules_once(isolated_db, monkeypatch):
    async def no_crowning(*_):
        pass
    monkeypatch.setattr(Scheduler, "_crown_bungus_jones", no_crowning)

    assert not teams.is_team_battle_active(config.TIMEZONE.localize(datetime(2026, 11, 29, 23, 59)))
    assert not teams.is_team_battle_active(config.TIMEZONE.localize(datetime(2026, 11, 30, 6, 59)))
    assert teams.is_team_battle_active(config.TIMEZONE.localize(datetime(2026, 11, 30, 7, 0)))

    p1 = add_player("1", "Connor")
    p2 = add_player("2", "Zach")
    add_score(p1, "2026-11-27", [95, 95, 95, 95, 95], 950)
    add_score(p2, "2026-11-27", [90, 90, 90, 90, 90], 900)

    # Pre-launch Sunday: no draft, no rules, no team record field
    ch_pre = FakeChannel()
    monkeypatch.setattr(teams, "mt_now", lambda: config.TIMEZONE.localize(datetime(2026, 11, 29, 12, 0)))
    monkeypatch.setattr(scheduler_mod, "mt_today", lambda: date(2026, 11, 29))
    asyncio.run(db.set_config("score_channel_id", "123"))
    asyncio.run(make_scheduler(ch_pre)._post_pending_summaries())
    assert [e.title for e in ch_pre.embeds if "Team" in e.title] == []
    assert asyncio.run(db.get_weekly_teams(2026, 48)) == []

    pre_stats = embeds.player_stats_embed("Connor", {"games_played": 1}, show_team_record=False)
    assert all(f.name != "⚔️ Team Record" for f in pre_stats.fields)

    # Launch Monday 7:00 AM MT: posts Weekly Recap + Week 49 Draft + Rules embed (once)
    ch_launch = FakeChannel()
    monkeypatch.setattr(teams, "mt_now", lambda: config.TIMEZONE.localize(datetime(2026, 11, 30, 7, 0)))
    monkeypatch.setattr(scheduler_mod, "mt_today", lambda: date(2026, 11, 30))
    asyncio.run(make_scheduler(ch_launch)._post_pending_summaries())
    launch_titles = [e.title for e in ch_launch.embeds]
    assert any("Week 49 Team Draft" in t for t in launch_titles)
    assert any("How It Works" in t for t in launch_titles)

    # Next Monday: posts Week 49 Results + Week 50 Draft, does NOT repost Rules embed
    add_score(p1, "2026-12-01", [95, 95, 95, 95, 95], 950)
    add_score(p2, "2026-12-01", [90, 90, 90, 90, 90], 900)
    ch_next = FakeChannel()
    monkeypatch.setattr(teams, "mt_now", lambda: config.TIMEZONE.localize(datetime(2026, 12, 7, 7, 0)))
    monkeypatch.setattr(scheduler_mod, "mt_today", lambda: date(2026, 12, 7))
    asyncio.run(make_scheduler(ch_next)._post_pending_summaries())
    next_titles = [e.title for e in ch_next.embeds]
    assert any("Team Battle Results" in t and "Week 49" in t for t in next_titles)
    assert any("Week 50 Team Draft" in t for t in next_titles)
    assert not any("How It Works" in t for t in next_titles)


def test_dynamic_command_registration_and_rules_embed():
    async def check():
        bot = commands.Bot(command_prefix="!", intents=discord.Intents.default())
        await bot.add_cog(leaderboard_mod.Leaderboard(bot))
        cog = bot.get_cog("Leaderboard")
        before_choices = [c.value for c in cog.leaderboard._params["view"].choices]
        assert "teams" not in before_choices
        assert bot.tree.get_command("teamrules") is None

        leaderboard_mod.enable_team_commands(bot)
        leaderboard_mod.enable_team_commands(bot)  # idempotent
        after_choices = [c.value for c in cog.leaderboard._params["view"].choices]
        assert after_choices.count("teams") == 1
        assert bot.tree.get_command("teamrules") is not None

    asyncio.run(check())

    rules = embeds.team_rules_embed()
    assert all(len(f.value) <= 1024 for f in rules.fields)
    assert len(rules) <= 6000


def test_scheduler_end_to_end_draft_daily_and_results(isolated_db, monkeypatch):
    async def no_crowning(*_):
        pass
    monkeypatch.setattr(Scheduler, "_crown_bungus_jones", no_crowning)

    p1 = add_player("1", "Connor")
    p2 = add_player("2", "Zach")
    # Week 48 scores
    add_score(p1, "2026-11-27", [95, 95, 95, 95, 95], 950)
    add_score(p2, "2026-11-27", [90, 90, 90, 90, 90], 900)

    # Monday of Week 49 (2026-11-30 7:00 AM MT): posts Weekly Recap for W48 + drafts W49 + posts rules
    ch1 = FakeChannel()
    monkeypatch.setattr(teams, "mt_now", lambda: config.TIMEZONE.localize(datetime(2026, 11, 30, 7, 0)))
    monkeypatch.setattr(scheduler_mod, "mt_today", lambda: date(2026, 11, 30))
    asyncio.run(db.set_config("score_channel_id", "123"))
    asyncio.run(make_scheduler(ch1)._post_pending_summaries())

    titles1 = [e.title for e in ch1.embeds]
    assert any("Weekly Recap" in t for t in titles1)
    assert any("Week 49 Team Draft" in t for t in titles1)
    assert any("How It Works" in t for t in titles1)
    assert not any("Team Battle Results" in t for t in titles1)

    # Connor & Zach post on Monday Nov 30 (Week 49)
    add_score(p1, "2026-11-30", [100, 90, 95, 95, 95], 965)
    add_score(p2, "2026-11-30", [90, 90, 90, 90, 90], 900)

    # Tuesday Dec 1 Daily Recap posts MapTap Daily (with badges) + dedicated Week 49 Team Battle play-by-play embed (+ Nov Monthly Recap)
    ch2 = FakeChannel()
    monkeypatch.setattr(teams, "mt_now", lambda: config.TIMEZONE.localize(datetime(2026, 12, 1, 7, 0)))
    monkeypatch.setattr(scheduler_mod, "mt_today", lambda: date(2026, 12, 1))
    asyncio.run(make_scheduler(ch2)._post_pending_summaries())
    daily_embed = next(e for e in ch2.embeds if "MapTap Daily" in e.title)
    team_daily_embed = next(e for e in ch2.embeds if e.title == "⚔️ Week 49 Team Battle")
    field_map = {f.name: f.value for f in daily_embed.fields}
    assert "🌋 Connor" in field_map["Leaderboard"]
    assert "🌊 Zach" in field_map["Leaderboard"]

    assert "Score:" in team_daily_embed.description
    team_fields = {f.name: f.value for f in team_daily_embed.fields}
    assert "1 of 1 played" in team_fields["🌋 Team Magma — Monday"]
    assert "Beat Ocean's daily average" in team_fields["🌋 Team Magma — Monday"]
    assert "🏆 Weekly Bonuses (Current Standings)" in team_fields
    assert "only added to the score once the week ends" in team_fields["🏆 Weekly Bonuses (Current Standings)"]

    # Next Monday Dec 7 (Week 50): posts W49 Team Battle Results, awards team_champion, drafts W50
    ch3 = FakeChannel()
    monkeypatch.setattr(teams, "mt_now", lambda: config.TIMEZONE.localize(datetime(2026, 12, 7, 7, 0)))
    monkeypatch.setattr(scheduler_mod, "mt_today", lambda: date(2026, 12, 7))
    asyncio.run(make_scheduler(ch3)._post_pending_summaries())
    titles3 = [e.title for e in ch3.embeds]
    assert any("Team Battle Results" in t and "Week 49" in t for t in titles3)
    assert any("Week 50 Team Draft" in t for t in titles3)

    # Connor won W49 -> 1W 0L and team_champion achievement
    assert asyncio.run(db.get_player_team_record(p1)) == (1, 0, 0)
    assert asyncio.run(db.get_player_team_record(p2)) == (0, 1, 0)
    assert asyncio.run(db.has_achievement(p1, "team_champion", "2026-W49"))
    assert not asyncio.run(db.has_achievement(p2, "team_champion", "2026-W49"))

    # Stats & Achievements embeds render cleanly
    stats_embed = embeds.player_stats_embed("Connor", {
        "games_played": 2, "total_score": 1915, "best_score": 965,
        "avg_score": 957.5, "rolling_avg": 957.5, "streak": 1,
        "turkeys": 0, "perfect_scores": 0, "perfect_rounds": 1,
        "fumbles": 0, "nice_count": 0, "team_wins": 1, "team_losses": 0, "team_ties": 0,
    })
    assert any(f.name == "⚔️ Team Record" and f.value == "1W – 0L" for f in stats_embed.fields)

    ach_rows = asyncio.run(db.get_player_achievements(p1))
    ach_embed = embeds.achievements_embed("Connor", ach_rows)
    assert "Team Champion" in ach_embed.description
