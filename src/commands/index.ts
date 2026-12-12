import {
  ChannelType,
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
  SlashCommandBuilder,
  TextChannel,
} from "discord.js";
import {
  getIsoWeek,
  HANDICAP_WINDOW_DAYS,
  MAPTAP_URL,
  MIN_HANDICAP_GAMES,
  mtToday,
  pad2,
  pad4,
} from "../config.js";
import * as db from "../database.js";
import * as embeds from "../embeds.js";
import { looksLikeMaptap, parseMaptapShare } from "../parser.js";
import { buildPlayerStats } from "../streak.js";
import * as teams from "../teams.js";
import { buildWebUrl } from "../web/links.js";

export function buildSlashCommands(
  teamActive: boolean,
): RESTPostAPIChatInputApplicationCommandsJSONBody[] {
  const choices: { name: string; value: string }[] = [
    { name: "All Time", value: "alltime" },
    { name: "Today", value: "daily" },
    { name: "This Week", value: "weekly" },
    { name: "This Month", value: "monthly" },
  ];
  if (teamActive) {
    choices.push({ name: "⚔️ Teams", value: "teams" });
  }
  choices.push({ name: "♿ Handicap", value: "handicap" });

  const leaderboardCmd = new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Show the MapTap leaderboard")
    .addStringOption((opt) =>
      opt
        .setName("view")
        .setDescription("Which leaderboard to show")
        .setRequired(false)
        .addChoices(...choices),
    );

  const mystatsCmd = new SlashCommandBuilder()
    .setName("mystats")
    .setDescription("Show your personal MapTap stats");

  const statsCmd = new SlashCommandBuilder()
    .setName("stats")
    .setDescription("Show another player's MapTap stats")
    .addUserOption((opt) =>
      opt.setName("user").setDescription("The player to look up").setRequired(true),
    );

  const achievementsCmd = new SlashCommandBuilder()
    .setName("achievements")
    .setDescription("View your MapTap achievements");

  const adminCmd = new SlashCommandBuilder()
    .setName("admin")
    .setDescription("Admin-only bot management")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((sub) =>
      sub
        .setName("set-channel")
        .setDescription("Set the channel where scores are posted")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel to watch")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reset")
        .setDescription("Reset ALL bot data (scores, achievements, config)")
        .addStringOption((opt) =>
          opt.setName("confirm").setDescription("Type yes to confirm").setRequired(false),
        ),
    )
    .addSubcommand((sub) => sub.setName("status").setDescription("Show bot configuration"))
    .addSubcommand((sub) =>
      sub
        .setName("link-player")
        .setDescription("Link a seeded player name to their Discord account")
        .addStringOption((opt) =>
          opt
            .setName("username")
            .setDescription("The name used when seeding (e.g. 'Zach Coury')")
            .setRequired(true),
        )
        .addUserOption((opt) =>
          opt.setName("user").setDescription("Their Discord account").setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("recover-scores")
        .setDescription("Re-process missed scores from channel history for a given date")
        .addStringOption((opt) =>
          opt
            .setName("date")
            .setDescription("Date to recover in YYYY-MM-DD format (defaults to today)")
            .setRequired(false),
        ),
    );

  const commands: RESTPostAPIChatInputApplicationCommandsJSONBody[] = [
    leaderboardCmd.toJSON(),
    mystatsCmd.toJSON(),
    statsCmd.toJSON(),
    achievementsCmd.toJSON(),
    adminCmd.toJSON(),
  ];

  if (teamActive) {
    const teamrulesCmd = new SlashCommandBuilder()
      .setName("teamrules")
      .setDescription("Explain how Weekly Team Battles and the snake draft work");
    commands.push(teamrulesCmd.toJSON());
  }

  return commands;
}

export function buildHandicapEntries(
  todayStr: string,
): { username: string; raw: number; adjusted: number }[] {
  const allPlayers = db.getAllPlayers();
  const qualifying: { player: db.PlayerRow; personalAvg: number; raw: number }[] = [];

  for (const p of allPlayers) {
    if (db.getPlayerGameCount(p.id) < MIN_HANDICAP_GAMES) continue;
    const rolling = db.getPlayerRollingAvg(p.id, HANDICAP_WINDOW_DAYS);
    if (rolling === null) continue;
    const todayScore = db.getScore(p.id, todayStr);
    if (!todayScore) continue;
    qualifying.push({ player: p, personalAvg: rolling, raw: todayScore.final_score });
  }

  if (qualifying.length === 0) return [];

  const groupAvg =
    qualifying.reduce((sum, q) => sum + q.personalAvg, 0) / qualifying.length;

  const entries = qualifying.map((q) => ({
    username: q.player.username,
    raw: q.raw,
    adjusted: q.raw + (groupAvg - q.personalAvg),
  }));
  entries.sort((a, b) => b.adjusted - a.adjusted);
  return entries;
}

async function handleLeaderboard(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply();

  const view = interaction.options.getString("view") ?? "alltime";
  const now = mtToday();

  let embed;
  let button: embeds.LinkButtonSpec;
  if (view === "daily") {
    const scores = db.getScoresForDate(now);
    const teamMap = teams.isTeamBattleActive() ? db.getTeamMapForDate(now) : null;
    embed = embeds.dailyLeaderboardTeaserEmbed(now, scores, teamMap);
    button = {
      label:
        scores.length > 0
          ? `View All ${scores.length} Players & Rounds`
          : "Open Live Daily Board",
      emoji: "🗺️",
      url: buildWebUrl(`/daily/${now}`),
    };
  } else if (view === "weekly") {
    const { isoYear, isoWeek } = getIsoWeek(now);
    const weeklyData = db.computeWeeklyScores(isoYear, isoWeek);
    const teamMap = teams.isTeamBattleActive() ? db.getTeamMapForWeek(isoYear, isoWeek) : null;
    embed = embeds.weeklyLeaderboardTeaserEmbed(isoYear, isoWeek, weeklyData, teamMap);
    button = {
      label: `Open Week ${isoWeek} Board`,
      emoji: "📅",
      url: buildWebUrl(`/weekly/${isoYear}-W${pad2(isoWeek)}`),
    };
  } else if (view === "teams") {
    const { isoYear, isoWeek } = getIsoWeek(now);
    const battle = teams.computeTeamBattle(isoYear, isoWeek, false);
    embed = embeds.teamBattleTeaserEmbed(isoYear, isoWeek, battle, false);
    button = {
      label: `Open Week ${isoWeek} Team Battle`,
      emoji: "⚔️",
      url: buildWebUrl(`/teams/${isoYear}-W${pad2(isoWeek)}`),
    };
  } else if (view === "monthly") {
    const [yearStr, monthStr] = now.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const monthlyData = db.computeMonthlyScores(year, month);
    embed = embeds.monthlyLeaderboardTeaserEmbed(year, month, monthlyData);
    button = {
      label: `Open ${embeds.MONTHS_FULL[month]} Board`,
      emoji: "🗓️",
      url: buildWebUrl(`/monthly/${pad4(year)}-${pad2(month)}`),
    };
  } else if (view === "handicap") {
    embed = embeds.handicapLeaderboardTeaserEmbed(buildHandicapEntries(now));
    button = {
      label: "Open Full Handicap Board",
      emoji: "♿",
      url: buildWebUrl(`/handicap/${now}`),
    };
  } else {
    const rows = db.getAllTimeLeaderboard();
    embed = embeds.allTimeLeaderboardTeaserEmbed(rows);
    button = {
      label: "Open All-Time Leaderboard",
      emoji: "🌍",
      url: buildWebUrl("/alltime"),
    };
  }

  await interaction.editReply({ embeds: [embed], components: [embeds.buildLinkRow([button])] });
}

async function handleAdmin(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({
      content: "You need Administrator permission for that.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const sub = interaction.options.getSubcommand();
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (sub === "set-channel") {
    const channel = interaction.options.getChannel("channel", true);
    db.setConfig("score_channel_id", channel.id);
    await interaction.editReply(
      `✅ Score channel set to ${channel.toString()}. I'll watch for MapTap pastes there.`,
    );
    return;
  }

  if (sub === "reset") {
    const confirm = interaction.options.getString("confirm") ?? "";
    if (confirm.toLowerCase() !== "yes") {
      await interaction.editReply(
        "⚠️ This will erase **all scores and achievements**. Run `/admin reset confirm:yes` to confirm.",
      );
      return;
    }
    db.resetAllData();
    await interaction.editReply("💥 All data has been reset.");
    return;
  }

  if (sub === "status") {
    const channelId = db.getConfig("score_channel_id");
    let channelStr: string;
    if (channelId) {
      const channel = interaction.guild?.channels.cache.get(channelId);
      channelStr = channel ? channel.toString() : `<#${channelId}> (not found)`;
    } else {
      channelStr = "Not configured — run `/admin set-channel`";
    }
    const row = embeds.buildLinkRow([
      {
        label: "Open Companion Web App",
        emoji: "🗺️",
        url: buildWebUrl("/daily"),
      },
    ]);
    await interaction.editReply({
      content: `**MapTapper 3000 Status**\nScore channel: ${channelStr}`,
      components: [row],
    });
    return;
  }

  if (sub === "link-player") {
    const username = interaction.options.getString("username", true);
    const user = interaction.options.getUser("user", true);
    const success = db.linkPlayer(username, user.id);
    if (success) {
      await interaction.editReply(
        `✅ Linked **${username}** to ${user.toString()}. Their legacy scores are now attached to their account.`,
      );
    } else {
      await interaction.editReply(
        `❌ Couldn't find a seeded player named **${username}**. Check the spelling matches exactly.`,
      );
    }
    return;
  }

  if (sub === "recover-scores") {
    const dateArg = (interaction.options.getString("date") ?? "").trim();
    const targetDate = dateArg || mtToday();

    const channelId = db.getConfig("score_channel_id");
    if (!channelId) {
      await interaction.editReply("No score channel configured.");
      return;
    }
    const channel = interaction.guild?.channels.cache.get(channelId);
    if (!channel || !channel.isTextBased()) {
      await interaction.editReply("Score channel not found.");
      return;
    }

    const textChannel = channel as TextChannel;
    let recovered = 0;
    let backfilled = 0;
    let skipped = 0;
    let fetched = 0;
    let beforeId: string | undefined;

    while (fetched < 500) {
      const batchSize = Math.min(100, 500 - fetched);
      const messages = await textChannel.messages.fetch({ limit: batchSize, before: beforeId });
      if (messages.size === 0) break;
      fetched += messages.size;

      for (const msg of messages.values()) {
        beforeId = msg.id;
        if (msg.author.bot) continue;
        if (!looksLikeMaptap(msg.content)) continue;
        const parsed = parseMaptapShare(msg.content);
        if (!parsed || parsed.gameDate !== targetDate) continue;

        const displayName = msg.member?.displayName ?? msg.author.displayName;
        const playerId = db.upsertPlayer(msg.author.id, displayName);
        const inserted = db.insertScore(
          playerId,
          parsed.gameDate,
          parsed.roundScores,
          parsed.finalScore,
          false,
          parsed.roundEmojis,
        );
        if (inserted) {
          recovered += 1;
          await msg.react("✅").catch(() => undefined);
        } else if (
          db.updateScoreEmojisIfMissing(playerId, parsed.gameDate, parsed.roundEmojis)
        ) {
          backfilled += 1;
        } else {
          skipped += 1;
        }
      }

      if (messages.size < batchSize) break;
    }

    if (recovered > 0) {
      await textChannel.send(
        "I'M BACK, BITCH! Do not worry, all scores from today will be recovered and counted.",
      );
    }

    const emojiNote = backfilled > 0 ? `, **${backfilled}** emoji sets backfilled` : "";
    await interaction.editReply(
      `Recovery complete for \`${targetDate}\`: **${recovered}** scores added${emojiNote}, **${skipped}** already on record.`,
    );
  }
}

export async function handleInteraction(interaction: ChatInputCommandInteraction): Promise<void> {
  const name = interaction.commandName;
  const today = mtToday();

  if (name === "leaderboard") {
    await handleLeaderboard(interaction);
    return;
  }

  if (name === "teamrules") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const row = embeds.buildLinkRow([
      {
        label: "Open Team Battle & Rules",
        emoji: "⚔️",
        url: buildWebUrl("/teams", { tab: "rules" }),
      },
    ]);
    await interaction.editReply({ embeds: [embeds.teamRulesEmbed()], components: [row] });
    return;
  }

  if (name === "mystats") {
    await interaction.deferReply();
    const player = db.getPlayerByDiscordId(interaction.user.id);
    if (!player) {
      await interaction.editReply({
        content: `No scores on record for you yet. Go play! <${MAPTAP_URL}>`,
      });
      return;
    }
    const displayName =
      interaction.member && "displayName" in interaction.member
        ? String(interaction.member.displayName)
        : interaction.user.displayName;
    const stats = buildPlayerStats(player.id, today);
    const badgeCount = db.getPlayerAchievements(player.id).length;
    const embed = embeds.playerStatsTeaserEmbed(
      displayName,
      stats,
      badgeCount,
      teams.isTeamBattleActive(),
    );
    const row = embeds.buildLinkRow([
      {
        label: "Open Full Player Profile",
        emoji: "👤",
        url: buildWebUrl(`/player/${encodeURIComponent(player.discord_id)}`),
      },
    ]);
    await interaction.editReply({ embeds: [embed], components: [row] });
    return;
  }

  if (name === "stats") {
    await interaction.deferReply();
    const targetUser = interaction.options.getUser("user", true);
    const member = interaction.guild?.members.cache.get(targetUser.id);
    const displayName = member?.displayName ?? targetUser.displayName;
    const player = db.getPlayerByDiscordId(targetUser.id);
    if (!player) {
      await interaction.editReply({ content: `No scores on record for ${displayName}.` });
      return;
    }
    const stats = buildPlayerStats(player.id, today);
    const badgeCount = db.getPlayerAchievements(player.id).length;
    const embed = embeds.playerStatsTeaserEmbed(
      displayName,
      stats,
      badgeCount,
      teams.isTeamBattleActive(),
    );
    const row = embeds.buildLinkRow([
      {
        label: "Open Full Player Profile",
        emoji: "👤",
        url: buildWebUrl(`/player/${encodeURIComponent(player.discord_id)}`),
      },
    ]);
    await interaction.editReply({ embeds: [embed], components: [row] });
    return;
  }

  if (name === "achievements") {
    await interaction.deferReply();
    const player = db.getPlayerByDiscordId(interaction.user.id);
    if (!player) {
      await interaction.editReply({ content: "No achievements yet — go play!" });
      return;
    }
    const displayName =
      interaction.member && "displayName" in interaction.member
        ? String(interaction.member.displayName)
        : interaction.user.displayName;
    const achRows = db.getPlayerAchievements(player.id);
    const row = embeds.buildLinkRow([
      {
        label: "Open Full Player Profile",
        emoji: "🏆",
        url: buildWebUrl(`/player/${encodeURIComponent(player.discord_id)}`),
      },
    ]);
    await interaction.editReply({
      embeds: [embeds.achievementsTeaserEmbed(displayName, achRows)],
      components: [row],
    });
    return;
  }

  if (name === "admin") {
    await handleAdmin(interaction);
  }
}
