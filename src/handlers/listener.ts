import type { EmbedBuilder, GuildMember } from "discord.js";
import * as ach from "../achievements.js";
import {
  CHEAT_ALERT_THRESHOLD,
  getIsoWeek,
  MAXG_DISCORD_ID,
  mtToday,
  TEAMS,
} from "../config.js";
import * as db from "../database.js";
import * as embeds from "../embeds.js";
import { looksLikeMaptap, parseMaptapShare } from "../parser.js";
import * as teams from "../teams.js";

export interface SendableChannel {
  id: string;
  send(payload: string | { content?: string; embeds?: EmbedBuilder[] }): Promise<unknown>;
}

export interface ClientLookup {
  channels: {
    cache: {
      get(id: string): unknown;
    };
  };
}

export interface MemberLike {
  id: string;
  nickname: string | null;
  setNickname(nick: string | null): Promise<unknown>;
}

export interface MessageLike {
  author: {
    id: string;
    bot: boolean;
    displayName: string;
  };
  member?: {
    displayName: string;
  } | null;
  guild: unknown;
  channel: SendableChannel;
  content: string;
  react(emoji: string): Promise<unknown>;
}

export async function handleMemberUpdate(
  oldMember: MemberLike,
  newMember: MemberLike,
  client: ClientLookup,
): Promise<void> {
  if (oldMember.nickname === newMember.nickname) return;
  const bungusId = db.getConfig("current_bungus_id");
  if (!bungusId || String(newMember.id) !== bungusId) return;
  if (newMember.nickname === "Bungus Jones") return;

  try {
    await newMember.setNickname("Bungus Jones");
  } catch {
    return;
  }

  const channelId = db.getConfig("score_channel_id");
  if (channelId) {
    const channel = client.channels.cache.get(channelId) as SendableChannel | undefined;
    if (channel) {
      await channel.send("No.");
    }
  }
}

export async function handleMessage(message: MessageLike): Promise<void> {
  if (message.author.bot) return;
  if (!message.guild) return;

  const channelId = db.getConfig("score_channel_id");
  if (!channelId || String(message.channel.id) !== channelId) return;

  if (!looksLikeMaptap(message.content)) return;

  const parsed = parseMaptapShare(message.content);
  if (!parsed) {
    await message.react("❌");
    return;
  }

  const displayName = message.member?.displayName ?? message.author.displayName;
  const playerId = db.upsertPlayer(String(message.author.id), displayName);

  const preRows = db.getAllTimeLeaderboard();
  const oldTop3: [string, number][] = preRows.slice(0, 3).map((r) => [r.username, r.best_score]);

  const preLowRows = db.getAllTimeLowestLeaderboard();
  const oldBottom3: [string, number][] = preLowRows
    .slice(0, 3)
    .map((r) => [r.username, r.worst_score]);

  const inserted = db.insertScore(
    playerId,
    parsed.gameDate,
    parsed.roundScores,
    parsed.finalScore,
    false,
    parsed.roundEmojis,
  );

  if (!inserted) {
    db.updateScoreEmojisIfMissing(playerId, parsed.gameDate, parsed.roundEmojis);
    await message.react("✅");
    return;
  }

  await message.react("✅");

  const { isoYear: gameYear, isoWeek: gameWeek } = getIsoWeek(parsed.gameDate);
  const joinedTeam = teams.assignLatecomer(gameYear, gameWeek, playerId);
  if (joinedTeam) {
    const tInfo = TEAMS[joinedTeam];
    await message.react(tInfo.emoji);
    await message.channel.send(
      `${tInfo.emoji} **${displayName}** has been drafted onto **${tInfo.name}** for Week ${gameWeek}!`,
    );
    const currWeek = getIsoWeek(mtToday());
    if (gameYear === currWeek.isoYear && gameWeek === currWeek.isoWeek && message.member) {
      await teams.assignMemberTeamRole(message.member as GuildMember, joinedTeam);
    }
  }

  const postRows = db.getAllTimeLeaderboard();
  const newTop3: [string, number][] = postRows.slice(0, 3).map((r) => [r.username, r.best_score]);
  const oldScores = oldTop3.map(([, s]) => s);
  const newScores = newTop3.map(([, s]) => s);
  if (JSON.stringify(oldScores) !== JSON.stringify(newScores)) {
    const embed = embeds.shakeupEmbed(displayName, oldTop3, newTop3, postRows);
    await message.channel.send({ embeds: [embed] });
    db.setConfig(
      "last_top3",
      JSON.stringify(newTop3.map(([username, best_score]) => ({ username, best_score }))),
    );
  }

  const postLowRows = db.getAllTimeLowestLeaderboard();
  const newBottom3: [string, number][] = postLowRows
    .slice(0, 3)
    .map((r) => [r.username, r.worst_score]);
  const oldLowScores = oldBottom3.map(([, s]) => s);
  const newLowScores = newBottom3.map(([, s]) => s);
  if (JSON.stringify(oldLowScores) !== JSON.stringify(newLowScores)) {
    const embed = embeds.shameBoardEmbed(
      displayName,
      oldBottom3,
      newBottom3,
      postLowRows.slice(0, 3),
    );
    await message.channel.send({ embeds: [embed] });
  }

  const immediate = ach.checkImmediateAchievements(
    playerId,
    parsed.roundScores,
    parsed.finalScore,
    parsed.gameDate,
  );
  for (const achievement of immediate) {
    const embed = embeds.immediateAchievementEmbed(
      displayName,
      String(message.author.id),
      achievement,
    );
    await message.channel.send({ embeds: [embed] });
  }

  const crown = ach.checkSexiestCrown(false);
  if (crown) {
    const previousUsername = crown.previousDiscordId
      ? (db.getPlayerByDiscordId(crown.previousDiscordId)?.username ?? null)
      : null;
    await message.channel.send({ embeds: [embeds.sexiestCrownEmbed(crown, previousUsername)] });
  }

  if (
    String(message.author.id) === MAXG_DISCORD_ID &&
    parsed.finalScore > CHEAT_ALERT_THRESHOLD &&
    !db.getConfig("maxg_cheat_alert_fired")
  ) {
    db.setConfig("maxg_cheat_alert_fired", "1");
    await message.react("🚨");
    await message.channel.send({
      embeds: [embeds.cheatDetectedEmbed(displayName, parsed.roundScores, parsed.finalScore)],
    });
  }
}
