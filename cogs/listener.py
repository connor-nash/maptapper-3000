"""
Listens for MapTap score pastes in the configured channel.
On valid parse: stores score, checks immediate achievements, reacts ✅.
On invalid (looks like MapTap but can't parse): reacts ❌.
"""

from datetime import date
import discord
from discord.ext import commands

import database as db
import achievements as ach
import embeds
import teams
from config import CHEAT_ALERT_THRESHOLD, MAXG_DISCORD_ID, TEAMS, mt_today
from parser import parse_maptap_share, looks_like_maptap


class Listener(commands.Cog):
    def __init__(self, bot: commands.Bot):
        self.bot = bot

    @commands.Cog.listener()
    async def on_member_update(self, before: discord.Member, after: discord.Member):
        if before.nick == after.nick:
            return
        bungus_id = await db.get_config("current_bungus_id")
        if not bungus_id or str(after.id) != bungus_id:
            return
        if after.nick == "Bungus Jones":
            return
        try:
            await after.edit(nick="Bungus Jones")
        except discord.Forbidden:
            return
        channel_id = await db.get_config("score_channel_id")
        if channel_id:
            channel = self.bot.get_channel(int(channel_id))
            if channel:
                await channel.send("No.")

    @commands.Cog.listener()
    async def on_message(self, message: discord.Message):
        if message.author.bot:
            return
        if not message.guild:
            return

        # Check if this is the configured score channel
        channel_id = await db.get_config("score_channel_id")
        if not channel_id or str(message.channel.id) != channel_id:
            return

        content = message.content
        if not looks_like_maptap(content):
            return

        parsed = parse_maptap_share(content)
        if parsed is None:
            await message.add_reaction("❌")
            return

        # Upsert player
        player_id = await db.upsert_player(
            str(message.author.id), message.author.display_name
        )

        # Capture all-time top 3 and bottom 3 before insert for shakeup detection
        pre_rows = await db.get_all_time_leaderboard()
        old_top3 = [(r["username"], r["best_score"]) for r in pre_rows[:3]]

        pre_low_rows = await db.get_all_time_lowest_leaderboard()
        old_bottom3 = [(r["username"], r["worst_score"]) for r in pre_low_rows[:3]]

        # Insert score (first post wins)
        inserted = await db.insert_score(
            player_id, parsed.game_date, parsed.round_scores, parsed.final_score
        )

        if not inserted:
            # Already have a score for this player/date — silently ignore
            await message.add_reaction("✅")

        # Auto-draft mid-week newcomers if teams are active for that game's ISO week
        game_year, game_week, _ = date.fromisoformat(parsed.game_date).isocalendar()
        joined_team = await teams.assign_latecomer(game_year, game_week, player_id)
        if joined_team:
            t_info = TEAMS[joined_team]
            await message.add_reaction(t_info["emoji"])
            await message.channel.send(
                f"{t_info['emoji']} **{message.author.display_name}** has been drafted onto "
                f"**{t_info['name']}** for Week {game_week}!"
            )
            if (game_year, game_week) == mt_today().isocalendar()[:2]:
                await teams.assign_member_team_role(message.author, joined_team)
            return

        await message.add_reaction("✅")

        # Auto-draft mid-week newcomers if teams are active for that game's ISO week
        game_year, game_week, _ = date.fromisoformat(parsed.game_date).isocalendar()
        joined_team = await teams.assign_latecomer(game_year, game_week, player_id)
        if joined_team:
            t_info = TEAMS[joined_team]
            await message.add_reaction(t_info["emoji"])
            await message.channel.send(
                f"{t_info['emoji']} **{message.author.display_name}** has been drafted onto "
                f"**{t_info['name']}** for Week {game_week}!"
            )
            if (game_year, game_week) == mt_today().isocalendar()[:2]:
                await teams.assign_member_team_role(message.author, joined_team)

        # Check all-time top 3 shakeup
        post_rows = await db.get_all_time_leaderboard()
        new_top3 = [(r["username"], r["best_score"]) for r in post_rows[:3]]
        old_scores = [s for _, s in old_top3]
        new_scores = [s for _, s in new_top3]
        if old_scores != new_scores:
            mover = message.author.display_name
            embed = embeds.shakeup_embed(mover, old_top3, new_top3, post_rows)
            await message.channel.send(embed=embed)
            import json
            await db.set_config("last_top3", json.dumps(
                [{"username": n, "best_score": s} for n, s in new_top3]
            ))

        # Check all-time bottom 3 shame board
        post_low_rows = await db.get_all_time_lowest_leaderboard()
        new_bottom3 = [(r["username"], r["worst_score"]) for r in post_low_rows[:3]]
        old_low_scores = [s for _, s in old_bottom3]
        new_low_scores = [s for _, s in new_bottom3]
        if old_low_scores != new_low_scores:
            mover = message.author.display_name
            embed = embeds.shame_board_embed(mover, old_bottom3, new_bottom3, post_low_rows[:3])
            await message.channel.send(embed=embed)

        # Check immediate achievements
        immediate = await ach.check_immediate_achievements(
            player_id, parsed.round_scores, parsed.final_score, parsed.game_date
        )
        for achievement in immediate:
            embed = embeds.immediate_achievement_embed(
                message.author.display_name, str(message.author.id), achievement
            )
            await message.channel.send(embed=embed)

        if (
            str(message.author.id) == MAXG_DISCORD_ID
            and parsed.final_score > CHEAT_ALERT_THRESHOLD
            and not await db.get_config("maxg_cheat_alert_fired")
        ):
            await db.set_config("maxg_cheat_alert_fired", "1")
            await message.add_reaction("🚨")
            await message.channel.send(
                embed=embeds.cheat_detected_embed(
                    message.author.display_name,
                    parsed.round_scores,
                    parsed.final_score,
                )
            )


async def setup(bot: commands.Bot):
    await bot.add_cog(Listener(bot))
