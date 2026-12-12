import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  escapeMarkdown,
} from "discord.js";
import * as ach from "./achievements.js";
import {
  daysInMonth,
  EMBED_COLOR,
  isoWeekDateRange,
  MAPTAP_URL,
  parseIsoDate,
  SEXIEST_EMOJI,
  TeamKey,
  TEAMS,
} from "./config.js";
import * as db from "./database.js";
import * as teams from "./teams.js";

const MEDAL: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

const FIELD_VALUE_LIMIT = 1024;
const ALL_TIME_ROW_LIMIT = 15;

const WEEKDAYS_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTHS_FULL = [
  "",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTHS_SHORT = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function utcWeekday(dateStr: string): number {
  const { year, month, day } = parseIsoDate(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function fmtFullDayMonthDay(dateStr: string): string {
  const { month, day } = parseIsoDate(dateStr);
  return `${WEEKDAYS_FULL[utcWeekday(dateStr)]}, ${MONTHS_SHORT[month]} ${day}`;
}

function fmtShortDayMonthDay(dateStr: string): string {
  const { month, day } = parseIsoDate(dateStr);
  return `${WEEKDAYS_SHORT[utcWeekday(dateStr)]}, ${MONTHS_SHORT[month]} ${day}`;
}

function fmtMonthDay(dateStr: string): string {
  const { month, day } = parseIsoDate(dateStr);
  return `${MONTHS_SHORT[month]} ${day}`;
}

function fmtShortDay(dateStr: string): string {
  return WEEKDAYS_SHORT[utcWeekday(dateStr)];
}

function fmtFullDay(dateStr: string): string {
  return WEEKDAYS_FULL[utcWeekday(dateStr)];
}

function medal(rank: number): string {
  return MEDAL[rank] ?? `**${rank}.**`;
}

function taggedName(
  username: string,
  discordId?: string | null,
  teamMap?: Record<string, TeamKey> | null,
): string {
  const escaped = escapeMarkdown(username);
  const marker =
    discordId && discordId === db.getConfig("sexiest_player_id") ? ` ${SEXIEST_EMOJI}` : "";
  if (teamMap && discordId && teamMap[discordId]) {
    return `${TEAMS[teamMap[discordId]].emoji} ${escaped}${marker}`;
  }
  return `${escaped}${marker}`;
}

function addListField(embed: EmbedBuilder, name: string, lines: string[]): void {
  // Discord rejects field values over 1024 chars, so long lists spill into unnamed continuation fields.
  let fieldName = name;
  let chunk: string[] = [];
  for (const line of lines) {
    if (chunk.length > 0 && [...chunk, line].join("\n").length > FIELD_VALUE_LIMIT) {
      embed.addFields({ name: fieldName, value: chunk.join("\n"), inline: false });
      fieldName = "\u200b";
      chunk = [];
    }
    chunk.push(line.slice(0, FIELD_VALUE_LIMIT));
  }
  if (chunk.length > 0) {
    embed.addFields({ name: fieldName, value: chunk.join("\n"), inline: false });
  }
}

function allTimeLines(rows: db.AllTimeRow[]): string[] {
  const lines = rows
    .slice(0, ALL_TIME_ROW_LIMIT)
    .map(
      (row, i) =>
        `${medal(i + 1)} **${row.username}** — ${row.best_score} best` +
        `  |  ${row.avg_score.toFixed(0)} avg  |  ${row.games_played} games`,
    );
  if (rows.length > ALL_TIME_ROW_LIMIT) {
    lines.push(`*…and ${rows.length - ALL_TIME_ROW_LIMIT} more*`);
  }
  return lines;
}

export function dailyLeaderboardEmbed(
  gameDate: string,
  scores: db.HighlightScoreInput[],
  teamMap?: Record<string, TeamKey> | null,
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`📍 MapTap Daily — ${fmtFullDayMonthDay(gameDate)}`)
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  if (scores.length === 0) {
    embed.setDescription(`Play today's game at [maptap.gg](${MAPTAP_URL})`);
    embed.addFields({ name: "No scores posted yet", value: "Be the first!", inline: false });
    return embed;
  }

  const lines = scores.map((row, i) => {
    const rounds = (JSON.parse(row.round_scores) as number[]).join(" · ");
    const name = taggedName(row.username, db.rowDiscordId(row), teamMap);
    return `${MEDAL[i + 1] ?? `${i + 1}.`} ${name} — **${row.final_score}**  ·  ${rounds}`;
  });
  addListField(embed, "Leaderboard", lines);

  const h = db.computeDailyHighlights(scores);
  const numbers = [
    `Group avg **${h.group_avg.toFixed(0)}** · ${h.player_count} players · ` +
      `Hardest round: R${h.hardest_round} (avg ${h.hardest_round_avg.toFixed(0)})`,
  ];
  if (h.shot) {
    const s = h.shot;
    const shotName = taggedName(s.username, s.discord_id, teamMap);
    numbers.push(
      `🎯 Shot of the day: **${shotName}** — ${s.score} on R${s.round}, ` +
        `group avg ${s.group_avg.toFixed(0)} (+${s.value.toFixed(0)})`,
    );
  }
  if (h.whiff) {
    const w = h.whiff;
    const whiffName = taggedName(w.username, w.discord_id, teamMap);
    numbers.push(
      `🫠 Whiff of the day: **${whiffName}** — ${w.score} on R${w.round} (−${w.cost} pts)`,
    );
  }
  embed.addFields({ name: "📊 The Day in Numbers", value: numbers.join("\n"), inline: false });
  return embed;
}

function periodNumbersLines(
  h: db.PeriodHighlights,
  unit: string,
  teamMap?: Record<string, TeamKey> | null,
): string[] {
  const hg = h.high_game;
  const hgName = taggedName(hg.username, hg.discord_id, teamMap);
  const lines = [
    `Group avg **${h.group_avg.toFixed(0)}** · Hardest day: ${fmtShortDayMonthDay(h.hardest_day.game_date)} (avg ${h.hardest_day.avg.toFixed(0)})`,
    `⚡ High game of the ${unit}: **${hgName}** — **${hg.score}** (${fmtShortDayMonthDay(hg.game_date)})`,
  ];
  if (h.shot) {
    const s = h.shot;
    const shotName = taggedName(s.username, s.discord_id, teamMap);
    lines.push(
      `🎯 Shot of the ${unit}: **${shotName}** — ${s.score} on R${s.round}, ` +
        `group avg ${s.group_avg.toFixed(0)} (+${s.value.toFixed(0)}, ${fmtMonthDay(s.game_date)})`,
    );
  }
  if (h.whiff) {
    const w = h.whiff;
    const whiffName = taggedName(w.username, w.discord_id, teamMap);
    lines.push(
      `🫠 Whiff of the ${unit}: **${whiffName}** — ${w.score} on R${w.round} ` +
        `(−${w.cost} pts, ${fmtMonthDay(w.game_date)})`,
    );
  }
  return lines;
}

export function weeklyLeaderboardEmbed(
  isoYear: number,
  isoWeek: number,
  weeklyData: db.WeeklyScoreEntry[],
  bungus?: { discord_id: string; username: string; worst_score: number; game_date: string } | null,
  weekScores?: db.ScoreWithPlayerRow[] | null,
  teamMap?: Record<string, TeamKey> | null,
): EmbedBuilder {
  const [startStr, endStr] = isoWeekDateRange(isoYear, isoWeek);
  const embed = new EmbedBuilder()
    .setTitle(
      `📅 Weekly Recap — ${fmtMonthDay(startStr)} – ${fmtMonthDay(endStr)} (Week ${isoWeek})`,
    )
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL)
    .setDescription(
      `Drop 2 lowest scores (including missed days), average the remaining 5.\nPlay at [maptap.gg](${MAPTAP_URL})`,
    );

  const active = weeklyData.filter((d) => d.weekly_score > 0);
  if (active.length === 0) {
    embed.addFields({ name: "No scores this week", value: "\u200b", inline: false });
    return embed;
  }

  const byAvg = [...active].sort((a, b) => b.weekly_avg - a.weekly_avg);
  const avgLines = byAvg.map(
    (d, i) =>
      `${MEDAL[i + 1] ?? `${i + 1}.`} ${taggedName(d.username, d.discord_id, teamMap)} — **${d.weekly_avg.toFixed(1)}**` +
      `  ·  ${d.best_score} best  ·  ${d.games_played}/7 days`,
  );
  addListField(embed, "🏅 Standings (Drop-2 Average)", avgLines);

  const h = db.computePeriodHighlights(weekScores ?? []);
  if (h) {
    embed.addFields({
      name: "📊 The Week in Numbers",
      value: periodNumbersLines(h, "week", teamMap).join("\n"),
      inline: false,
    });
  }

  if (bungus) {
    const bungusName = taggedName(bungus.username, bungus.discord_id, teamMap);
    embed.addFields({
      name: "💩 Bungus Jones",
      value: `**${bungusName}** — **${bungus.worst_score}** (${fmtShortDayMonthDay(bungus.game_date)})`,
      inline: false,
    });
  }

  return embed;
}

export function monthlyLeaderboardEmbed(
  year: number,
  month: number,
  monthlyData: db.MonthlyScoreEntry[],
  monthScores?: db.ScoreWithPlayerRow[] | null,
): EmbedBuilder {
  const numDays = daysInMonth(year, month);
  const embed = new EmbedBuilder()
    .setTitle(`🗓️ Monthly Recap — ${MONTHS_FULL[month]} ${year}`)
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL)
    .setDescription(
      `Drop 8 lowest scores (including missed days), average the remaining.\nPlay at [maptap.gg](${MAPTAP_URL})`,
    );

  if (monthlyData.length === 0) {
    embed.addFields({ name: "No scores this month", value: "\u200b", inline: false });
    return embed;
  }

  const byAvg = [...monthlyData].sort((a, b) => b.monthly_avg - a.monthly_avg);
  const avgLines = byAvg.map(
    (d, i) =>
      `${MEDAL[i + 1] ?? `${i + 1}.`} ${escapeMarkdown(d.username)} — **${d.monthly_avg.toFixed(1)}**` +
      `  ·  ${d.best_score} best  ·  ${d.games_played}/${numDays} days`,
  );
  addListField(embed, "🏅 Standings (Drop-8 Average)", avgLines);

  const h = db.computePeriodHighlights(monthScores ?? []);
  if (h) {
    embed.addFields({
      name: "📊 The Month in Numbers",
      value: periodNumbersLines(h, "month").join("\n"),
      inline: false,
    });
  }

  return embed;
}

export function allTimeLeaderboardEmbed(rows: db.AllTimeRow[]): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle("🌍 All-Time Leaderboard")
    .setDescription("Ranked by best single score.")
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  if (rows.length === 0) {
    embed.addFields({ name: "No scores yet", value: "\u200b", inline: false });
    return embed;
  }

  addListField(embed, "Rankings", allTimeLines(rows));
  return embed;
}

export function shakeupEmbed(
  moverName: string,
  oldTop3: [string, number][],
  newTop3: [string, number][],
  allRows: db.AllTimeRow[],
): EmbedBuilder {
  const oldNames = oldTop3.map(([n]) => n);
  const newNames = newTop3.map(([n]) => n);
  const idx = newNames.indexOf(moverName);
  const newRank = idx >= 0 ? idx + 1 : 1;
  const wasInTop3 = oldNames.includes(moverName);

  let verb: string;
  if (newRank === 1) verb = "moves to #1";
  else if (wasInTop3) verb = `moves up to #${newRank}`;
  else verb = `crashes into the top 3 at #${newRank}`;

  const bumpedOff = oldNames.filter((n) => !newNames.includes(n));
  const droppedWithin = newNames.filter(
    (n) => oldNames.includes(n) && n !== moverName && newNames.indexOf(n) > oldNames.indexOf(n),
  );

  let suffix = "";
  if (newRank === 1 && oldNames.length > 0 && oldNames[0] !== moverName) {
    suffix = ` **${oldNames[0]}** has been dethroned.`;
  } else if (bumpedOff.length > 0) {
    suffix = ` **${bumpedOff[0]}** has been removed from the podium.`;
  } else if (droppedWithin.length > 0) {
    suffix = ` **${droppedWithin[0]}** has been reminded of their place.`;
  }

  const embed = new EmbedBuilder()
    .setTitle("🌍 All-Time Leaderboard")
    .setDescription(`🥊 **${moverName}** ${verb} all time.${suffix}`)
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);
  addListField(embed, "Ranked by best single score", allTimeLines(allRows));
  return embed;
}

export function shameBoardEmbed(
  moverName: string,
  oldBottom3: [string, number][],
  newBottom3: [string, number][],
  bottomRows: db.AllTimeLowestRow[],
): EmbedBuilder {
  const oldNames = oldBottom3.map(([n]) => n);
  const newNames = newBottom3.map(([n]) => n);
  const idx = newNames.indexOf(moverName);
  const newRank = idx >= 0 ? idx + 1 : null;
  const wasInBottom3 = oldNames.includes(moverName);

  let message: string;
  if (newRank === 1) {
    message = wasInBottom3
      ? `💀 **${moverName}** somehow found a new low. Incredible.`
      : `💀 **${moverName}** has claimed the worst score in recorded history.`;
  } else if (newRank !== null) {
    message = wasInBottom3
      ? `💀 **${moverName}** digs deeper into the shame board at #${newRank}.`
      : `💀 **${moverName}** crashes into the shame board at #${newRank}.`;
  } else {
    message = `💀 **${moverName}** has shaken up the shame board.`;
  }

  const bumpedOff = oldNames.filter((n) => !newNames.includes(n));
  if (bumpedOff.length > 0) {
    message += ` **${bumpedOff[0]}** has been mercifully removed from the dishonor roll.`;
  }

  const lines = bottomRows.map(
    (row) =>
      `💀 **${row.username}** — ${row.worst_score} worst` +
      `  |  ${row.avg_score.toFixed(0)} avg  |  ${row.games_played} games`,
  );

  const embed = new EmbedBuilder()
    .setTitle("🗑️ All-Time Shame Board")
    .setDescription(message)
    .setColor(0xe74c3c)
    .setURL(MAPTAP_URL);
  addListField(embed, "Personal worst scores", lines);
  return embed;
}

export function handicapLeaderboardEmbed(
  entries: { username: string; raw: number; adjusted: number }[],
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle("♿ Handicap Leaderboard")
    .setDescription(
      "Adjusted score = your score + (group avg − your 30-day avg). Levels the playing field.",
    )
    .setColor(EMBED_COLOR);

  if (entries.length === 0) {
    embed.addFields({
      name: "Not enough data yet",
      value: "Need at least a few days of scores.",
      inline: false,
    });
    return embed;
  }

  const lines = entries.map((e, i) => {
    const delta = e.adjusted - e.raw;
    const deltaStr = delta >= 0 ? `+${delta.toFixed(0)}` : delta.toFixed(0);
    return (
      `${medal(i + 1)} **${e.username}** — ${e.adjusted.toFixed(0)} adj ` +
      `*(raw ${e.raw}, handicap ${deltaStr})*`
    );
  });

  addListField(embed, "Rankings", lines);
  return embed;
}

export interface PlayerStats {
  games_played: number;
  total_score: number;
  best_score: number | null;
  avg_score: number;
  rolling_avg: number;
  streak: number;
  turkeys: number;
  perfect_scores: number;
  perfect_rounds: number;
  fumbles: number;
  nice_count: number;
  team_wins: number;
  team_losses: number;
  team_ties: number;
}

export function playerStatsEmbed(
  username: string,
  stats: PlayerStats,
  showTeamRecord = true,
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`📊 Stats — ${username}`)
    .setColor(EMBED_COLOR)
    .addFields(
      { name: "Games Played", value: String(stats.games_played), inline: true },
      { name: "All-Time Total", value: stats.total_score.toLocaleString("en-US"), inline: true },
      {
        name: "Personal Best",
        value: stats.best_score !== null ? String(stats.best_score) : "—",
        inline: true,
      },
      { name: "All-Time Avg", value: stats.avg_score.toFixed(1), inline: true },
      { name: "30-Day Avg", value: stats.rolling_avg.toFixed(1), inline: true },
      { name: "Current Streak", value: `${stats.streak} days`, inline: true },
      { name: "🦃 Turkeys", value: String(stats.turkeys), inline: true },
      { name: "🎯 Perfect Scores", value: String(stats.perfect_scores), inline: true },
      { name: "💯 Perfect Rounds", value: String(stats.perfect_rounds), inline: true },
      { name: "🫗 Fumbles", value: String(stats.fumbles), inline: true },
      { name: `${SEXIEST_EMOJI} Sixty-Nines`, value: String(stats.nice_count), inline: true },
    );

  if (showTeamRecord) {
    const record =
      `${stats.team_wins}W – ${stats.team_losses}L` +
      (stats.team_ties ? ` – ${stats.team_ties}T` : "");
    embed.addFields({ name: "⚔️ Team Record", value: record, inline: true });
  }
  return embed;
}

const ACHIEVEMENT_LABELS: Record<string, string> = {
  perfect_score: "🎯 Perfect Score (1000)",
  turkey: "🦃 The Turkey (3× 100 in one game)",
  four_banger: "4️⃣ 4 Banger (4× 100 in one game)",
  fumble: "🏈 Fumble",
  twinsies: "👯 Twinsies",
  lost_bud: "🗺️ I Think Yer Fuckin' Lost Bud",
  most_improved: "📈 Most Improved",
  get_a_life: "🤪 Get a Life",
  mia: "🫧 MIA",
  sixty_nine: "🇰🇿 Very Nice (69)",
  team_champion: "🏆 Team Champion",
};

export function achievementsEmbed(username: string, achievements: db.AchievementRow[]): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`🏆 Achievements — ${username}`)
    .setColor(EMBED_COLOR);

  if (achievements.length === 0) {
    embed.setDescription("No achievements yet. Get out there and play!");
    return embed;
  }

  const byType = new Map<string, db.AchievementRow[]>();
  for (const a of achievements) {
    let t = a.achievement_type;
    if (t.startsWith("score_milestone_")) t = "score_milestone";
    else if (t.startsWith("perfect_round_milestone_")) t = "perfect_round_milestone";
    const list = byType.get(t);
    if (list) list.push(a);
    else byType.set(t, [a]);
  }

  const lines: string[] = [];
  for (const [achievementType, entries] of byType.entries()) {
    let label = ACHIEVEMENT_LABELS[achievementType];
    if (!label) {
      if (achievementType === "score_milestone") label = "🏆 Score Milestone";
      else if (achievementType === "perfect_round_milestone") label = "💯 Perfect Round Milestone";
      else {
        label = achievementType
          .split("_")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ");
      }
    }
    lines.push(`**${label}** × ${entries.length}`);
  }

  embed.setDescription(lines.join("\n"));
  return embed;
}

export function dailyAchievementsField(
  achievements: ach.PeriodAchievement[],
): [string, string][] {
  const fields: [string, string][] = [];
  for (const a of achievements) {
    if (a.type === "twinsies") {
      const playersStr = (a.players ?? []).map((n) => `**${n}**`).join(" & ");
      fields.push([
        "👯 Twinsies",
        `${playersStr} both scored **${a.metadata.score}**. Suspicious.`,
      ]);
    }
  }
  return fields;
}

export function weeklyAchievementsFields(
  achievements: ach.PeriodAchievement[],
  teamMap?: Record<string, TeamKey> | null,
): [string, string][] {
  const fields: [string, string][] = [];
  for (const a of achievements) {
    if (a.type === "lost_bud") {
      const m = a.metadata;
      const name = taggedName(a.username ?? "", a.discord_id, teamMap);
      fields.push([
        "🗺️ I Think Yer Fuckin' Lost Bud",
        `**${name}** scored **${m.score}** on round ${m.round} (${m.date}) — the worst single guess all week.`,
      ]);
    }
  }
  return fields;
}

function fmtPts(pts: number): string {
  if (pts > 0) return `+${pts.toLocaleString("en-US")}`;
  if (pts < 0) return `−${Math.abs(pts).toLocaleString("en-US")}`;
  return "0";
}

function bonusDetail(b: teams.BonusEntry): string {
  if (b.key === "team_avg" || b.key === "clutch_r5") {
    const mV = b.magma_val ?? 0;
    const oV = b.ocean_val ?? 0;
    return b.outcome === "ocean"
      ? `${oV.toFixed(1)} vs ${mV.toFixed(1)}`
      : `${mV.toFixed(1)} vs ${oV.toFixed(1)}`;
  }
  if (b.key === "high_game") {
    if (b.outcome === "magma" || b.outcome === "ocean") {
      const h = b.outcome === "magma" ? b.magma_holder : b.ocean_holder;
      return h ? `${escapeMarkdown(h.username)} ${h.final_score}` : "";
    }
    return b.magma_holder ? String(b.magma_holder.final_score) : "";
  }
  if (!b.detail || b.detail.holders.length === 0) return "";
  const score = b.detail.score;
  return b.detail.holders
    .map((h) => `${escapeMarkdown(h.username)} ${score} ${fmtShortDay(h.game_date)}`)
    .join(", ");
}

function bonusLines(bonuses: teams.BonusEntry[], isFinal = true): string[] {
  const lines: string[] = [];
  for (const b of bonuses) {
    const outcome = b.outcome;
    if (outcome === "none") {
      lines.push(`${b.emoji} ${b.label} (${fmtPts(b.weight)}) — No games yet`);
      continue;
    }
    const detail = bonusDetail(b);
    const detailStr = detail ? ` (${detail})` : "";
    if (!isFinal) {
      let status: string;
      if (outcome === "tie") {
        status = "Tied";
      } else {
        const emoji = TEAMS[outcome].emoji;
        status = b.weight < 0 ? `${emoji} holds` : `${emoji} leads`;
      }
      lines.push(`${b.emoji} **${b.label} (${fmtPts(b.weight)}):** ${status}${detailStr}`);
    } else if (outcome === "tie") {
      lines.push(`**${fmtPts(b.magma_pts)} each** — ${b.label}${detailStr}`);
    } else {
      const emoji = TEAMS[outcome].emoji;
      const pts = outcome === "magma" ? b.magma_pts : b.ocean_pts;
      lines.push(`**${fmtPts(pts)} to ${emoji}** — ${b.label}${detailStr}`);
    }
  }
  if (!isFinal && bonuses.length > 0) {
    lines.push("*Still up for grabs — only added to the score once the week ends.*");
  }
  return lines;
}

export function dailyTeamBattleEmbed(
  gameDate: string,
  battle: teams.TeamBattle,
  day: teams.DayBreakdown | null,
): EmbedBuilder {
  const dayName = fmtFullDay(gameDate);
  const mPts = battle.magma_points;
  const oPts = battle.ocean_points;

  const embed = new EmbedBuilder()
    .setTitle(`⚔️ Week ${battle.iso_week} Team Battle`)
    .setDescription(
      `Score: 🌋 Magma **${mPts.toLocaleString("en-US")}** · 🌊 Ocean **${oPts.toLocaleString("en-US")}**`,
    )
    .setColor(battle.winner ? TEAMS[battle.winner].color : EMBED_COLOR)
    .setURL(MAPTAP_URL);

  for (const key of ["magma", "ocean"] as const) {
    const info = TEAMS[key];
    let value: string;
    if (!day) {
      value = "No games posted.";
    } else {
      const t = day.teams[key];
      const avgStr = t.avg !== null ? ` · Average: ${t.avg.toFixed(1)}` : "";
      const lines = [`${t.played} of ${t.roster_size} played${avgStr}`];
      if (t.events.length > 0) {
        for (const [pts, desc] of t.events) {
          lines.push(`${fmtPts(pts)} — ${desc}`);
        }
      } else {
        lines.push("No points earned or lost");
      }
      lines.push(`**${dayName} total: ${fmtPts(t.total)}**`);
      value = lines.join("\n");
    }
    embed.addFields({ name: `${info.emoji} ${info.name} — ${dayName}`, value, inline: false });
  }

  embed.addFields({
    name: "🏆 Weekly Bonuses (Current Standings)",
    value: bonusLines(battle.bonuses, false).join("\n"),
    inline: false,
  });
  return embed;
}

export function teamBattleEmbed(
  isoYear: number,
  isoWeek: number,
  battle: teams.TeamBattle | null,
  isFinal = true,
): EmbedBuilder {
  const [startStr, endStr] = isoWeekDateRange(isoYear, isoWeek);
  const span = `${fmtMonthDay(startStr)} – ${fmtMonthDay(endStr)}`;

  if (!battle) {
    return new EmbedBuilder()
      .setTitle(`⚔️ Week ${isoWeek} Team Battle (${span})`)
      .setDescription(
        "No teams have been drafted for this week yet. Teams are snake-drafted every Monday at 7 AM MT.",
      )
      .setColor(EMBED_COLOR)
      .setURL(MAPTAP_URL);
  }

  const mPts = battle.magma_points;
  const oPts = battle.ocean_points;
  const winner = battle.winner;

  let desc: string;
  let color: number;
  if (battle.total_games === 0) {
    desc = "No games posted yet this week — first scores are on the clock!";
    color = EMBED_COLOR;
  } else if (winner) {
    const wInfo = TEAMS[winner];
    const verb = isFinal ? "wins" : "leads";
    const hi = Math.max(mPts, oPts).toLocaleString("en-US");
    const lo = Math.min(mPts, oPts).toLocaleString("en-US");
    const tb = battle.tiebreaker_used ? " *(week avg tiebreaker)*" : "";
    desc = `🏆 ${wInfo.emoji} **${wInfo.name} ${verb} ${hi} to ${lo}**${tb}`;
    color = wInfo.color;
  } else {
    desc = `🤝 **Tied at ${mPts.toLocaleString("en-US")}!**`;
    color = EMBED_COLOR;
  }

  const title = isFinal
    ? `⚔️ Week ${isoWeek} Team Battle Results (${span})`
    : `⚔️ Week ${isoWeek} Team Battle (Live)`;
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setDescription(desc)
    .setColor(color)
    .setURL(MAPTAP_URL);

  for (const day of battle.days) {
    const dayLines = (["magma", "ocean"] as const).map((key) => {
      const t = day.teams[key];
      const summary =
        t.events.length > 0
          ? t.events.map(([pts, , short]) => `${short} (${fmtPts(pts)})`).join(", ")
          : "no points";
      return `${TEAMS[key].emoji} **${fmtPts(t.total)}:** ${summary}`;
    });
    addListField(embed, `📅 ${fmtFullDay(day.game_date)} (${fmtMonthDay(day.game_date)})`, dayLines);
  }

  if (battle.bonuses.length > 0) {
    const bonusTitle = isFinal ? "🏆 Weekly Bonuses" : "🏆 Weekly Bonuses (Current Standings)";
    embed.addFields({
      name: bonusTitle,
      value: bonusLines(battle.bonuses, isFinal).join("\n"),
      inline: false,
    });
  }

  const rosterLines = (["magma", "ocean"] as const).map(
    (k) =>
      `${TEAMS[k].emoji} ` +
      (battle.members[k].map((m) => escapeMarkdown(m.username)).join(", ") || "—"),
  );
  addListField(embed, "👥 Rosters", rosterLines);
  return embed;
}

export function teamDraftEmbed(
  isoYear: number,
  isoWeek: number,
  prevWeek: number,
  roster: db.WeeklyTeamRow[],
): EmbedBuilder {
  const [startStr, endStr] = isoWeekDateRange(isoYear, isoWeek);
  const embed = new EmbedBuilder()
    .setTitle(`🧢 Week ${isoWeek} Team Draft — ${fmtMonthDay(startStr)} – ${fmtMonthDay(endStr)}`)
    .setDescription(
      `Snake-drafted from Week ${prevWeek} Drop-2 averages. Latecomers auto-join the smaller or underdog team when they post.`,
    )
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  for (const key of ["magma", "ocean"] as const) {
    const info = TEAMS[key];
    const members = roster.filter((r) => r.team_key === key);
    const avg =
      members.length > 0 ? members.reduce((s, r) => s + r.draft_avg, 0) / members.length : 0;
    const picks = members
      .map((r) =>
        r.draft_rank !== null
          ? `#${r.draft_rank} ${escapeMarkdown(r.username)} (${r.draft_avg.toFixed(1)})`
          : escapeMarkdown(r.username),
      )
      .join(" · ");
    embed.addFields({
      name: `${info.emoji} ${info.name} (Draft Avg: ${avg.toFixed(1)})`,
      value: picks || "—",
      inline: false,
    });
  }

  return embed;
}

export function teamRulesEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle("⚔️ Weekly Team Battles — How It Works")
    .setDescription(
      "Every Monday through Sunday, the server splits into two balanced teams—" +
        "🌋 **Team Magma** and 🌊 **Team Ocean**—to battle across weighted challenges " +
        "alongside the normal individual leaderboards.",
    )
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL)
    .addFields(
      {
        name: "🧢 Monday Snake Draft (7:00 AM MT)",
        value:
          "• **Who's in:** Everyone who posted at least 1 score the prior week is eligible.\n" +
          "• **Balanced draft:** Players are ranked by their prior week's Drop-2 average and snake-drafted " +
          "(1→🌋, 2→🌊, 3→🌊, 4→🌋…) so both teams start even.\n" +
          "• **Mid-week newcomers:** Didn't play last week? Your first score this week auto-drafts you onto the smaller or underdog team.\n" +
          "• **Missed days don't tank team average:** Your team's weekly average only averages games actually played (no 0s added for skipped days).",
        inline: false,
      },
      {
        name: "🎨 Team Colors, Badges & Daily Recaps",
        value:
          "• **Discord chat & sidebar:** You'll get a **🌋 Team Magma** or **🌊 Team Ocean** role so your name appears in your team's color and sidebar group.\n" +
          "• **Leaderboards:** Your 🌋 or 🌊 badge shows next to your name in Daily/Weekly recaps and `/leaderboard`.\n" +
          "• **Daily play-by-play:** Every 7 AM MT Daily Recap posts a breakdown showing every point each team earned or lost yesterday.",
        inline: false,
      },
      {
        name: "⚡ Daily Points (Earned Every Day)",
        value:
          "• 📅 **Beat the other team's daily average:** +500 (+250 each on a tie)\n" +
          "• 🏅 **Daily Top 3 players:** +400 for 1st, +200 for 2nd, +100 for 3rd (ties split)\n" +
          "• 💯 **Every perfect 100 round:** +100 each\n" +
          "• 🔥 **950+ games:** +200 per 950–999 game (+500 for a 1000)\n" +
          "• 💩 **Worst score of the day:** −150\n" +
          "• 🤦 **Fumbles:** −200 each",
        inline: false,
      },
      {
        name: "🏆 Weekly Bonuses (Awarded at Week's End)",
        value:
          "• 🏆 **Best team average for the week:** +2,500\n" +
          "• ⚡ **Highest single game of the week:** +1,500\n" +
          "• 🎯 **Best Round 5 average:** +1,000\n" +
          "• 💩 **Worst game of the week:** −500\n" +
          "• 🪓 **Worst single round of the week:** −300\n" +
          "*(Mid-week standings are shown as a preview, but points only count once the week ends! Ties split 50/50; overall ties break on weekly team average.)*",
        inline: false,
      },
      {
        name: "🏅 Rewards & Commands",
        value:
          "• **Prizes:** Winning teammates earn **🏆 Team Champion** and W–L credit in `/mystats`.\n" +
          "• **Commands:** `/leaderboard` (**⚔️ Teams**) for the week's play-by-play · `/teamrules` to pull this up anytime.",
        inline: false,
      },
    );
}

export function monthlyAchievementsFields(
  achievements: ach.PeriodAchievement[],
): [string, string][] {
  const fields: [string, string][] = [];
  const getALifeNames: string[] = [];
  const miaEntries: [string, number | string][] = [];

  for (const a of achievements) {
    const m = a.metadata;
    if (a.type === "most_improved") {
      fields.push([
        "📈 Most Improved",
        `**${a.username}** — avg went from ${(m.prev_avg as number).toFixed(1)} → ${(m.curr_avg as number).toFixed(1)} ` +
          `(+${(m.improvement as number).toFixed(1)} pts)`,
      ]);
    } else if (a.type === "get_a_life") {
      getALifeNames.push(a.username ?? "");
    } else if (a.type === "mia") {
      miaEntries.push([a.username ?? "", (m.games_played as number | string) ?? "?"]);
    }
  }

  if (getALifeNames.length > 0) {
    const namesStr = getALifeNames.map((n) => `**${n}**`).join(", ");
    fields.push([
      "🤪 Get a Life",
      `${namesStr} played every single day this month. Seek help.`,
    ]);
  }

  if (miaEntries.length > 0) {
    const miaStr = miaEntries.map(([name, games]) => `**${name}** (${games} games)`).join(", ");
    fields.push(["🫧 MIA", miaStr]);
  }

  return fields;
}

export function sexiestCrownEmbed(
  crown: ach.SexiestCrown,
  previousUsername: string | null,
): EmbedBuilder {
  const { holder, standings } = crown;
  const plural = holder.count === 1 ? "round" : "rounds";
  const description = previousUsername
    ? `**${escapeMarkdown(holder.username)}** dethrones **${escapeMarkdown(previousUsername)}** with **${holder.count}** sixty-nine ${plural}.`
    : `**${escapeMarkdown(holder.username)}** takes the crown with **${holder.count}** sixty-nine ${plural}.`;
  const embed = new EmbedBuilder()
    .setTitle(`${SEXIEST_EMOJI} SEXIEST PLAYER ALIVE`)
    .setDescription(description)
    .setColor(0xe91e63);
  const runnersUp = standings.slice(1, 3).map((r) => {
    const note = r.count === holder.count ? " (tied, got there later)" : "";
    return `${escapeMarkdown(r.username)} — ${r.count}${note}`;
  });
  if (runnersUp.length > 0) {
    embed.addFields({ name: "Runners-up", value: runnersUp.join("\n"), inline: false });
  }
  return embed;
}

export function immediateAchievementEmbed(
  username: string,
  _discordId: string,
  achievement: ach.ImmediateAchievement,
): EmbedBuilder {
  const t = achievement.type;
  const m = achievement.metadata;

  if (t === "perfect_score") {
    return new EmbedBuilder()
      .setTitle("🎯 PERFECT SCORE")
      .setDescription(`**${username}** just scored 1000. An absolute moment.`)
      .setColor(0xffd700);
  }
  if (t === "turkey") {
    return new EmbedBuilder()
      .setTitle("🦃 THE TURKEY")
      .setDescription(`**${username}** hit ${m.perfect_rounds} perfect 100s in one game. Gobble gobble.`)
      .setColor(EMBED_COLOR);
  }
  if (t === "four_banger") {
    return new EmbedBuilder()
      .setTitle("4️⃣ 4 BANGER")
      .setDescription(`**${username}** put up ${m.perfect_rounds} perfect 100s in one game. Four. Banger.`)
      .setColor(0xffd700);
  }
  if (t === "score_milestone") {
    const milestone = m.milestone as number;
    const total = m.total as number;
    return new EmbedBuilder()
      .setTitle(`🏆 ${milestone.toLocaleString("en-US")} POINTS`)
      .setDescription(
        `**${username}** has crossed **${milestone.toLocaleString("en-US")}** cumulative points (${total.toLocaleString("en-US")} total). Legend.`,
      )
      .setColor(0xffd700);
  }
  if (t === "perfect_round_milestone") {
    const milestone = m.milestone as number;
    return new EmbedBuilder()
      .setTitle(`💯 ${milestone} PERFECT ROUNDS`)
      .setDescription(
        `**${username}** has now scored a perfect 100 on **${milestone}** individual rounds.`,
      )
      .setColor(EMBED_COLOR);
  }
  if (t === "fumble") {
    return new EmbedBuilder()
      .setTitle("🏈 FUMBLE")
      .setDescription(
        `**${username}** fumbled it. Round ${m.worst_round} score of **${m.worst_score}** ` +
          `tanked what should have been a ${m.projected}. Got ${m.actual} instead.`,
      )
      .setColor(0xe67e22);
  }
  if (t === "sixty_nine") {
    const rounds = (m.rounds as number[]) ?? [];
    const roundStr =
      rounds.length === 1
        ? `round ${rounds[0]}`
        : `${rounds.slice(0, -1).map((r) => `round ${r}`).join(", ")} and round ${rounds[rounds.length - 1]}`;
    return new EmbedBuilder()
      .setTitle("🇰🇿 VERY NICE!! I LIKE THIS!")
      .setDescription(`**${username}** scored a 69 on ${roundStr}.`)
      .setColor(EMBED_COLOR);
  }
  if (t === "deja_vu") {
    return new EmbedBuilder()
      .setTitle("🔁 DÉJÀ VU")
      .setDescription(`**${username}** scored ${m.score}. Again. Exactly ${m.score}. Are you okay?`)
      .setColor(EMBED_COLOR);
  }
  return new EmbedBuilder()
    .setTitle("Achievement Unlocked")
    .setDescription(`**${username}**: ${t}`)
    .setColor(EMBED_COLOR);
}

function maxgForensicReason(roundScores: number[], finalScore: number): string {
  const [r1, , r3, r4, r5] = roundScores;
  const reasons = [
    `Round 4 (${r4}) and Round 5 (${r5}) weighted precision exceeds historical 3× multiplier baselines by +3.8σ ` +
      `(expected: ${finalScore - 47}, actual: ${finalScore}). Score provisionally logged pending review.`,
    `Telemetry on this ${finalScore} submission (R1=${r1}, R3=${r3}, R5=${r5}) triggered heuristic flag #409-B: ` +
      "suspiciously low mouse-pan entropy after Round 2. Score provisionally logged pending review.",
  ];

  const perfectIdxs = roundScores
    .map((s, i) => (s === 100 ? i + 1 : null))
    .filter((x): x is number => x !== null);
  if (perfectIdxs.length > 0) {
    reasons.unshift(
      `Round ${perfectIdxs[0]} (100) paired with a ${r4}/${r5} closing split yields a 0.0003% probability ` +
        "of not having Google Maps open on a second monitor. Score provisionally logged pending review.",
    );
  }

  for (let i = 0; i < 4; i++) {
    if (Math.abs(roundScores[i] - roundScores[i + 1]) <= 1) {
      reasons.unshift(
        `Consecutive rounds R${i + 1} (${roundScores[i]}) and R${i + 2} (${roundScores[i + 1]}) exhibit ` +
          "non-human coordinate clustering (p < 0.0004), matching a known StreetView zoom-script signature. " +
          "Score provisionally logged pending review.",
      );
      break;
    }
  }

  return reasons[finalScore % reasons.length];
}

export interface LinkButtonSpec {
  label: string;
  emoji?: string;
  url: string;
}

export function buildLinkRow(buttons: LinkButtonSpec[]): ActionRowBuilder<ButtonBuilder> {
  const row = new ActionRowBuilder<ButtonBuilder>();
  for (const b of buttons.slice(0, 5)) {
    const text = b.emoji ? `${b.emoji} ${b.label}` : b.label;
    row.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel(text.slice(0, 80))
        .setURL(b.url),
    );
  }
  return row;
}

export function dailyMorningTeaserEmbed(
  gameDate: string,
  scores: db.HighlightScoreInput[],
  teamMap?: Record<string, TeamKey> | null,
  dailyAchievements: ach.PeriodAchievement[] = [],
  dailyBattle?: {
    iso_year: number;
    iso_week: number;
    battle: teams.TeamBattle;
    day: teams.DayBreakdown | null;
  } | null,
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`📍 MapTap Daily — ${fmtFullDayMonthDay(gameDate)}`)
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  if (scores.length === 0) {
    embed.setDescription(
      `No scores posted for this day.\nPlay today's game at [maptap.gg](${MAPTAP_URL})`,
    );
  } else {
    const groupAvg = scores.reduce((sum, r) => sum + r.final_score, 0) / scores.length;
    const top3Lines = scores.slice(0, 3).map((row, i) => {
      const name = taggedName(row.username, db.rowDiscordId(row), teamMap);
      return `${MEDAL[i + 1]} ${name} — **${row.final_score}**`;
    });
    const remaining = scores.length - 3;
    const footerLine =
      remaining > 0
        ? `*+ ${remaining} more ${remaining === 1 ? "player" : "players"} · Group avg ${groupAvg.toFixed(0)}*`
        : `*${scores.length} ${scores.length === 1 ? "player" : "players"} · Group avg ${groupAvg.toFixed(0)}*`;
    embed.setDescription([...top3Lines, footerLine].join("\n"));
  }

  for (const [name, value] of dailyAchievementsField(dailyAchievements)) {
    embed.addFields({ name, value, inline: false });
  }

  if (dailyBattle) {
    const b = dailyBattle.battle;
    const d = dailyBattle.day;
    let statusLine: string;
    if (b.total_games === 0) {
      statusLine = "No games posted yet this week.";
    } else if (b.winner) {
      const wInfo = TEAMS[b.winner];
      const hi = Math.max(b.magma_points, b.ocean_points).toLocaleString("en-US");
      const lo = Math.min(b.magma_points, b.ocean_points).toLocaleString("en-US");
      statusLine = `${wInfo.emoji} **${wInfo.name}** leads **${hi}** to **${lo}**`;
    } else {
      statusLine = `🤝 Tied at **${b.magma_points.toLocaleString("en-US")}**`;
    }

    const lines = [statusLine];
    if (d) {
      const dayName = fmtFullDay(gameDate);
      const mDay = d.teams.magma.total;
      const oDay = d.teams.ocean.total;
      if (mDay > oDay) {
        lines.push(`*(Magma took ${dayName} ${fmtPts(mDay)} to ${fmtPts(oDay)})*`);
      } else if (oDay > mDay) {
        lines.push(`*(Ocean took ${dayName} ${fmtPts(oDay)} to ${fmtPts(mDay)})*`);
      } else {
        lines.push(`*(Split ${dayName} at ${fmtPts(mDay)} each)*`);
      }
    }

    embed.addFields({
      name: `⚔️ Week ${b.iso_week} Team Battle`,
      value: lines.join("\n"),
      inline: false,
    });
  }

  return embed;
}

export function weeklyTeaserEmbed(
  isoYear: number,
  isoWeek: number,
  weeklyData: db.WeeklyScoreEntry[],
  bungus?: { discord_id: string; username: string; worst_score: number; game_date: string } | null,
  weeklyAchievements: ach.PeriodAchievement[] = [],
  teamMap?: Record<string, TeamKey> | null,
): EmbedBuilder {
  const [startStr, endStr] = isoWeekDateRange(isoYear, isoWeek);
  const embed = new EmbedBuilder()
    .setTitle(
      `📅 Weekly Recap — ${fmtMonthDay(startStr)} – ${fmtMonthDay(endStr)} (Week ${isoWeek})`,
    )
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  const active = weeklyData
    .filter((d) => d.weekly_score > 0)
    .sort((a, b) => b.weekly_avg - a.weekly_avg);

  if (active.length === 0) {
    embed.setDescription("No scores posted this week.");
  } else {
    const top3Lines = active.slice(0, 3).map(
      (d, i) =>
        `${MEDAL[i + 1]} ${taggedName(d.username, d.discord_id, teamMap)} — **${d.weekly_avg.toFixed(1)} avg** · ${d.best_score} best (${d.games_played}/7)`,
    );
    const remaining = active.length - 3;
    if (remaining > 0) {
      top3Lines.push(`*+ ${remaining} more ${remaining === 1 ? "player" : "players"} on the full recap*`);
    }
    embed.setDescription(top3Lines.join("\n"));
  }

  if (bungus) {
    const bungusName = taggedName(bungus.username, bungus.discord_id, teamMap);
    embed.addFields({
      name: "💩 Bungus Jones",
      value: `**${bungusName}** — **${bungus.worst_score}** (${fmtShortDayMonthDay(bungus.game_date)})`,
      inline: false,
    });
  }

  for (const [name, value] of weeklyAchievementsFields(weeklyAchievements, teamMap)) {
    embed.addFields({ name, value, inline: false });
  }

  return embed;
}

export function teamBattleTeaserEmbed(
  isoYear: number,
  isoWeek: number,
  battle: teams.TeamBattle | null,
  isFinal = true,
): EmbedBuilder {
  const [startStr, endStr] = isoWeekDateRange(isoYear, isoWeek);
  const span = `${fmtMonthDay(startStr)} – ${fmtMonthDay(endStr)}`;

  if (!battle) {
    return new EmbedBuilder()
      .setTitle(`⚔️ Week ${isoWeek} Team Battle (${span})`)
      .setDescription(
        "No teams have been drafted for this week yet. Teams are snake-drafted every Monday at 7 AM MT.",
      )
      .setColor(EMBED_COLOR)
      .setURL(MAPTAP_URL);
  }

  const mPts = battle.magma_points;
  const oPts = battle.ocean_points;
  const winner = battle.winner;
  const mCount = battle.members.magma.length;
  const oCount = battle.members.ocean.length;

  let headline: string;
  let color: number;
  if (battle.total_games === 0) {
    headline = "No games posted yet this week — first scores are on the clock!";
    color = EMBED_COLOR;
  } else if (winner) {
    const wInfo = TEAMS[winner];
    const verb = isFinal ? "wins" : "leads";
    const hi = Math.max(mPts, oPts).toLocaleString("en-US");
    const lo = Math.min(mPts, oPts).toLocaleString("en-US");
    const tb = battle.tiebreaker_used ? " *(week avg tiebreaker)*" : "";
    headline = `🏆 ${wInfo.emoji} **${wInfo.name} ${verb} ${hi} to ${lo}**${tb}`;
    color = wInfo.color;
  } else {
    headline = `🤝 **Tied at ${mPts.toLocaleString("en-US")}!**`;
    color = EMBED_COLOR;
  }

  const rosterLine = `🌋 ${mCount} players vs 🌊 ${oCount} players · ${battle.total_games} games played`;
  const lines = [headline, rosterLine];

  if (isFinal && battle.total_games > 0) {
    lines.push(
      `Daily Pts: 🌋 ${battle.running_points.magma.toLocaleString("en-US")} · 🌊 ${battle.running_points.ocean.toLocaleString("en-US")}`,
      `Weekly Bonuses: 🌋 ${fmtPts(battle.bonus_points.magma)} · 🌊 ${fmtPts(battle.bonus_points.ocean)}`,
    );
  }

  const title = isFinal
    ? `⚔️ Week ${isoWeek} Team Battle Results (${span})`
    : `⚔️ Week ${isoWeek} Team Battle (Live)`;
  return new EmbedBuilder()
    .setTitle(title)
    .setDescription(lines.join("\n"))
    .setColor(color)
    .setURL(MAPTAP_URL);
}

export function teamDraftTeaserEmbed(
  isoYear: number,
  isoWeek: number,
  prevWeek: number,
  roster: db.WeeklyTeamRow[],
): EmbedBuilder {
  const [startStr, endStr] = isoWeekDateRange(isoYear, isoWeek);
  const embed = new EmbedBuilder()
    .setTitle(`🧢 Week ${isoWeek} Team Draft — ${fmtMonthDay(startStr)} – ${fmtMonthDay(endStr)}`)
    .setDescription(
      `Snake-drafted from Week ${prevWeek} Drop-2 averages. Tap below to view full draft order & rosters.`,
    )
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  for (const key of ["magma", "ocean"] as const) {
    const info = TEAMS[key];
    const members = roster.filter((r) => r.team_key === key);
    const avg =
      members.length > 0 ? members.reduce((s, r) => s + r.draft_avg, 0) / members.length : 0;
    const topPicks = members
      .slice(0, 3)
      .map((r) =>
        r.draft_rank !== null
          ? `#${r.draft_rank} ${escapeMarkdown(r.username)} (${r.draft_avg.toFixed(1)})`
          : escapeMarkdown(r.username),
      )
      .join(" · ");
    const extra = members.length > 3 ? ` · *+${members.length - 3} more*` : "";
    embed.addFields({
      name: `${info.emoji} ${info.name} (${members.length} players · Avg ${avg.toFixed(1)})`,
      value: `${topPicks || "—"}${extra}`,
      inline: false,
    });
  }

  return embed;
}

export function monthlyTeaserEmbed(
  year: number,
  month: number,
  monthlyData: db.MonthlyScoreEntry[],
  monthlyAchievements: ach.PeriodAchievement[] = [],
): EmbedBuilder {
  const numDays = daysInMonth(year, month);
  const embed = new EmbedBuilder()
    .setTitle(`🗓️ Monthly Recap — ${MONTHS_FULL[month]} ${year}`)
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  const byAvg = [...monthlyData].sort((a, b) => b.monthly_avg - a.monthly_avg);
  if (byAvg.length === 0) {
    embed.setDescription("No scores posted this month.");
  } else {
    const lines = byAvg.slice(0, 3).map(
      (d, i) =>
        `${MEDAL[i + 1]} ${escapeMarkdown(d.username)} — **${d.monthly_avg.toFixed(1)} avg** · ${d.best_score} best (${d.games_played}/${numDays})`,
    );
    const remaining = byAvg.length - 3;
    if (remaining > 0) {
      lines.push(`*+ ${remaining} more ${remaining === 1 ? "player" : "players"} on the full recap*`);
    }
    embed.setDescription(lines.join("\n"));
  }

  for (const [name, value] of monthlyAchievementsFields(monthlyAchievements)) {
    embed.addFields({ name, value, inline: false });
  }

  return embed;
}

function moreLine(total: number, shown: number): string | null {
  const rem = total - shown;
  if (rem <= 0) return null;
  return `*…and ${rem} more on the live board*`;
}

export function dailyLeaderboardTeaserEmbed(
  gameDate: string,
  scores: db.HighlightScoreInput[],
  teamMap?: Record<string, TeamKey> | null,
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`📍 MapTap Daily — ${fmtFullDayMonthDay(gameDate)} (${scores.length} posted)`)
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  if (scores.length === 0) {
    embed.setDescription(`No scores posted yet today. Play at [maptap.gg](${MAPTAP_URL})`);
    return embed;
  }

  const lines = scores.slice(0, 5).map((row, i) => {
    const name = taggedName(row.username, db.rowDiscordId(row), teamMap);
    return `${MEDAL[i + 1] ?? `${i + 1}.`} ${name} — **${row.final_score}**`;
  });
  const tail = moreLine(scores.length, 5);
  if (tail) lines.push(tail);
  embed.setDescription(lines.join("\n"));
  return embed;
}

export function weeklyLeaderboardTeaserEmbed(
  isoYear: number,
  isoWeek: number,
  weeklyData: db.WeeklyScoreEntry[],
  teamMap?: Record<string, TeamKey> | null,
): EmbedBuilder {
  const [startStr, endStr] = isoWeekDateRange(isoYear, isoWeek);
  const active = weeklyData
    .filter((d) => d.weekly_score > 0)
    .sort((a, b) => b.weekly_avg - a.weekly_avg);
  const embed = new EmbedBuilder()
    .setTitle(`📅 This Week — ${fmtMonthDay(startStr)} – ${fmtMonthDay(endStr)} (Week ${isoWeek})`)
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  if (active.length === 0) {
    embed.setDescription("No scores posted yet this week.");
    return embed;
  }

  const lines = active.slice(0, 5).map(
    (d, i) =>
      `${MEDAL[i + 1] ?? `${i + 1}.`} ${taggedName(d.username, d.discord_id, teamMap)} — **${d.weekly_avg.toFixed(1)} avg** · ${d.best_score} best (${d.games_played}/7)`,
  );
  const tail = moreLine(active.length, 5);
  if (tail) lines.push(tail);
  embed.setDescription(lines.join("\n"));
  return embed;
}

export function monthlyLeaderboardTeaserEmbed(
  year: number,
  month: number,
  monthlyData: db.MonthlyScoreEntry[],
): EmbedBuilder {
  const numDays = daysInMonth(year, month);
  const byAvg = [...monthlyData].sort((a, b) => b.monthly_avg - a.monthly_avg);
  const embed = new EmbedBuilder()
    .setTitle(`🗓️ ${MONTHS_FULL[month]} ${year} Leaderboard`)
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  if (byAvg.length === 0) {
    embed.setDescription("No scores posted yet this month.");
    return embed;
  }

  const lines = byAvg.slice(0, 5).map(
    (d, i) =>
      `${MEDAL[i + 1] ?? `${i + 1}.`} ${escapeMarkdown(d.username)} — **${d.monthly_avg.toFixed(1)} avg** · ${d.best_score} best (${d.games_played}/${numDays})`,
  );
  const tail = moreLine(byAvg.length, 5);
  if (tail) lines.push(tail);
  embed.setDescription(lines.join("\n"));
  return embed;
}

export function allTimeLeaderboardTeaserEmbed(rows: db.AllTimeRow[]): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle("🌍 All-Time Leaderboard")
    .setColor(EMBED_COLOR)
    .setURL(MAPTAP_URL);

  if (rows.length === 0) {
    embed.setDescription("No scores yet.");
    return embed;
  }

  const lines = rows.slice(0, 5).map(
    (row, i) =>
      `${medal(i + 1)} **${escapeMarkdown(row.username)}** — **${row.best_score}** best · ${row.avg_score.toFixed(0)} avg · ${row.games_played} games`,
  );
  const tail = moreLine(rows.length, 5);
  if (tail) lines.push(tail);
  embed.setDescription(lines.join("\n"));
  return embed;
}

export function handicapLeaderboardTeaserEmbed(
  entries: { username: string; raw: number; adjusted: number }[],
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle("♿ Handicap Leaderboard")
    .setColor(EMBED_COLOR);

  if (entries.length === 0) {
    embed.setDescription("Not enough qualifying data for today yet.");
    return embed;
  }

  const lines = entries.slice(0, 5).map((e, i) => {
    const delta = e.adjusted - e.raw;
    const deltaStr = delta >= 0 ? `+${delta.toFixed(0)}` : delta.toFixed(0);
    return `${medal(i + 1)} **${escapeMarkdown(e.username)}** — **${e.adjusted.toFixed(0)}** adj *(raw ${e.raw}, ${deltaStr})*`;
  });
  const tail = moreLine(entries.length, 5);
  if (tail) lines.push(tail);
  embed.setDescription(lines.join("\n"));
  return embed;
}

export function playerStatsTeaserEmbed(
  username: string,
  stats: PlayerStats,
  badgeCount: number,
  showTeamRecord = true,
): EmbedBuilder {
  const bestStr = stats.best_score !== null ? String(stats.best_score) : "—";
  const teamPart = showTeamRecord
    ? `  ·  ⚔️ ${stats.team_wins}W–${stats.team_losses}L${stats.team_ties ? `–${stats.team_ties}T` : ""}`
    : "";

  const lines = [
    `**Best:** ${bestStr}  ·  **30d Avg:** ${stats.rolling_avg.toFixed(1)}  ·  **All Avg:** ${stats.avg_score.toFixed(1)}`,
    `**Games:** ${stats.games_played}  ·  **Streak:** ${stats.streak}d${teamPart}`,
    `🎯 ${stats.perfect_rounds} Perfect Rds  ·  🦃 ${stats.turkeys}  ·  🏆 ${badgeCount} Badges`,
  ];

  return new EmbedBuilder()
    .setTitle(`📊 Stats — ${username}`)
    .setDescription(lines.join("\n"))
    .setColor(EMBED_COLOR);
}

export function achievementsTeaserEmbed(
  username: string,
  achievements: db.AchievementRow[],
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`🏆 Achievements — ${username}`)
    .setColor(EMBED_COLOR);

  if (achievements.length === 0) {
    embed.setDescription("No achievements yet. Get out there and play!");
    return embed;
  }

  const byType = new Map<string, number>();
  for (const a of achievements) {
    let t = a.achievement_type;
    if (t.startsWith("score_milestone_")) t = "score_milestone";
    else if (t.startsWith("perfect_round_milestone_")) t = "perfect_round_milestone";
    byType.set(t, (byType.get(t) ?? 0) + 1);
  }

  const entries = [...byType.entries()];
  const lines = entries.slice(0, 5).map(([achievementType, count]) => {
    let label = ACHIEVEMENT_LABELS[achievementType];
    if (!label) {
      if (achievementType === "score_milestone") label = "🏆 Score Milestone";
      else if (achievementType === "perfect_round_milestone") label = "💯 Perfect Round Milestone";
      else {
        label = achievementType
          .split("_")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ");
      }
    }
    return `**${label}** × ${count}`;
  });
  if (entries.length > 5) {
    lines.push(`*…and ${entries.length - 5} more badge types on your profile*`);
  }

  embed.setDescription(lines.join("\n"));
  return embed;
}

export function cheatDetectedEmbed(
  username: string,
  roundScores: number[],
  finalScore: number,
): EmbedBuilder {
  const confidence = `99.${(finalScore % 9) + 1}%`;
  return new EmbedBuilder()
    .setTitle("🚨 CHEATING DETECTED")
    .setDescription(`Suspicious activity flagged on **${escapeMarkdown(username)}**'s **${finalScore}** submission.`)
    .setColor(0xe74c3c)
    .setURL(MAPTAP_URL)
    .addFields({
      name: "🔍 Forensic Finding",
      value: maxgForensicReason(roundScores, finalScore),
      inline: false,
    })
    .setFooter({ text: `Confidence: ${confidence}` });
}
