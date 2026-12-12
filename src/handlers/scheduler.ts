import type { ActionRowBuilder, ButtonBuilder, EmbedBuilder, Guild } from "discord.js";
import * as ach from "../achievements.js";
import {
  addDays,
  getIsoWeek,
  mtNow,
  mtToday,
  pad2,
  pad4,
  parseIsoDate,
  SUMMARY_HOUR,
  SUMMARY_MINUTE,
  weekdayIndex,
} from "../config.js";
import * as db from "../database.js";
import * as embeds from "../embeds.js";
import * as teams from "../teams.js";
import { buildWebUrl } from "../web/links.js";

export interface SchedulerChannel {
  guild?: Guild | null;
  send(payload: {
    embeds: EmbedBuilder[];
    components?: ActionRowBuilder<ButtonBuilder>[];
  }): Promise<unknown>;
}

export interface SchedulerClient {
  channels: {
    cache: {
      get(id: string): unknown;
    };
  };
}

export class Scheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly client: SchedulerClient,
    private readonly syncTeamCommandsFn?: () => Promise<void>,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, 60_000);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const now = mtNow();
      if (
        now.hour < SUMMARY_HOUR ||
        (now.hour === SUMMARY_HOUR && now.minute < SUMMARY_MINUTE)
      ) {
        return;
      }
      await this.postPendingSummaries();
    } catch (err) {
      console.error("Scheduler tick failed:", err);
    } finally {
      this.running = false;
    }
  }

  async startupCatchup(): Promise<void> {
    try {
      const now = mtNow();
      if (
        now.hour > SUMMARY_HOUR ||
        (now.hour === SUMMARY_HOUR && now.minute >= SUMMARY_MINUTE)
      ) {
        await this.postPendingSummaries();
      }
      await this.checkShakeupCatchup();
    } catch (err) {
      console.error("Startup catch-up failed:", err);
    }
  }

  async postPendingSummaries(): Promise<void> {
    const channelId = db.getConfig("score_channel_id");
    if (!channelId) return;
    const channel = this.client.channels.cache.get(channelId) as SchedulerChannel | undefined;
    if (!channel) return;

    const today = mtToday();
    const yesterday = addDays(today, -1);
    await this.postOnce("daily", yesterday, () => this.postDailySummary(channel, yesterday));
    await this.runSafely("Sexiest crown", () => this.announceSexiestCrown(channel));

    // Always target the most recently completed week/month so a missed Monday or 1st still posts.
    const lastWeek = addDays(today, -(weekdayIndex(today) + 7));
    const { isoYear, isoWeek } = getIsoWeek(lastWeek);
    const prevPeriod = `${isoYear}-W${pad2(isoWeek)}`;
    const weeklyPosted = await this.postOnce("weekly", prevPeriod, () =>
      this.postWeeklySummary(channel, isoYear, isoWeek),
    );
    if (weeklyPosted) {
      await this.runSafely("Bungus crowning", () =>
        this.crownBungusJones(channel.guild ?? null, isoYear, isoWeek),
      );
    }

    if (teams.isTeamBattleActive()) {
      if (this.syncTeamCommandsFn) {
        await this.runSafely("Sync team slash commands", this.syncTeamCommandsFn);
      }
      await this.processTeamResults(channel, isoYear, isoWeek, prevPeriod);
      const { isoYear: currYear, isoWeek: currWeek } = getIsoWeek(today);
      await this.processTeamDraft(channel, currYear, currWeek, isoYear, isoWeek);
    }

    const { year: currY, month: currM } = parseIsoDate(today);
    const lastMonthYear = currM === 1 ? currY - 1 : currY;
    const lastMonth = currM === 1 ? 12 : currM - 1;
    await this.postOnce("monthly", `${pad4(lastMonthYear)}-${pad2(lastMonth)}`, () =>
      this.postMonthlySummary(channel, lastMonthYear, lastMonth),
    );
  }

  private async postOnce(
    summaryType: string,
    period: string,
    post: () => Promise<void>,
  ): Promise<boolean> {
    if (db.isSummaryPosted(summaryType, period)) return false;
    if (!(await this.runSafely(`${summaryType} summary for ${period}`, post))) return false;
    db.markSummaryPosted(summaryType, period);
    return true;
  }

  private async runSafely(label: string, action: () => Promise<void>): Promise<boolean> {
    try {
      await action();
      return true;
    } catch (err) {
      console.error(`${label} failed:`, err);
      return false;
    }
  }

  async checkShakeupCatchup(): Promise<void> {
    const channelId = db.getConfig("score_channel_id");
    if (!channelId) return;
    const channel = this.client.channels.cache.get(channelId) as SchedulerChannel | undefined;
    if (!channel) return;

    const currentRows = db.getAllTimeLeaderboard();
    const currentTop3: [string, number][] = currentRows
      .slice(0, 3)
      .map((r) => [r.username, r.best_score]);

    const stored = db.getConfig("last_top3");
    if (!stored) {
      db.setConfig(
        "last_top3",
        JSON.stringify(currentTop3.map(([username, best_score]) => ({ username, best_score }))),
      );
      return;
    }

    const lastTop3 = JSON.parse(stored) as { username: string; best_score: number }[];
    const lastScores = lastTop3.map((d) => d.best_score);
    const currentScores = currentTop3.map(([, s]) => s);
    if (JSON.stringify(lastScores) === JSON.stringify(currentScores)) return;

    const oldScores = new Set(lastScores);
    const mover =
      currentTop3.find(([, score]) => !oldScores.has(score))?.[0] ??
      (currentTop3.length > 0 ? currentTop3[0][0] : null);
    if (!mover) return;

    const oldTop3Tuples: [string, number][] = lastTop3.map((d) => [d.username, d.best_score]);
    const shakeup = embeds.shakeupEmbed(mover, oldTop3Tuples, currentTop3, currentRows);
    await channel.send({ embeds: [shakeup] });
    db.setConfig(
      "last_top3",
      JSON.stringify(currentTop3.map(([username, best_score]) => ({ username, best_score }))),
    );
  }

  private async announceSexiestCrown(channel: SchedulerChannel): Promise<void> {
    const crown = ach.checkSexiestCrown(true);
    if (!crown) return;
    const previousUsername = crown.previousDiscordId
      ? (db.getPlayerByDiscordId(crown.previousDiscordId)?.username ?? null)
      : null;
    await channel.send({ embeds: [embeds.sexiestCrownEmbed(crown, previousUsername)] });
  }

  private async postDailySummary(channel: SchedulerChannel, forDate: string): Promise<void> {
    const scores = db.getScoresForDate(forDate);
    const teamMap = teams.isTeamBattleActive() ? db.getTeamMapForDate(forDate) : null;
    const dailyAchievements = ach.checkDailyAchievements(forDate);
    const dailyBattle = teams.getDailyTeamBattle(forDate);

    const embed = embeds.dailyMorningTeaserEmbed(
      forDate,
      scores,
      teamMap,
      dailyAchievements,
      dailyBattle,
    );

    const buttons: embeds.LinkButtonSpec[] = [
      { label: "Open Full Recap", emoji: "🗺️", url: buildWebUrl(`/daily/${forDate}`) },
    ];
    if (dailyBattle) {
      buttons.push({
        label: `Week ${dailyBattle.iso_week} Team Battle`,
        emoji: "⚔️",
        url: buildWebUrl(`/teams/${dailyBattle.iso_year}-W${pad2(dailyBattle.iso_week)}`, {
          day: forDate,
        }),
      });
    }

    await channel.send({ embeds: [embed], components: [embeds.buildLinkRow(buttons)] });
  }

  private async postWeeklySummary(
    channel: SchedulerChannel,
    isoYear: number,
    isoWeek: number,
  ): Promise<void> {
    const weeklyData = db.computeWeeklyScores(isoYear, isoWeek);
    const bungus = db.getWeeklyBungus(isoYear, isoWeek);
    const teamMap = teams.isTeamBattleActive() ? db.getTeamMapForWeek(isoYear, isoWeek) : null;
    const weeklyAchievements = ach.checkWeeklyAchievements(isoYear, isoWeek);

    const embed = embeds.weeklyTeaserEmbed(
      isoYear,
      isoWeek,
      weeklyData,
      bungus,
      weeklyAchievements,
      teamMap,
    );
    const row = embeds.buildLinkRow([
      {
        label: `Open Week ${isoWeek} Recap`,
        emoji: "📅",
        url: buildWebUrl(`/weekly/${isoYear}-W${pad2(isoWeek)}`),
      },
    ]);

    await channel.send({ embeds: [embed], components: [row] });
  }

  async crownBungusJones(
    guild: Guild | null | undefined,
    isoYear: number,
    isoWeek: number,
  ): Promise<void> {
    if (!guild) return;
    const bungus = db.getWeeklyBungus(isoYear, isoWeek);
    const prevId = db.getConfig("current_bungus_id");
    const newId = bungus ? bungus.discord_id : "";

    // Update current_bungus_id BEFORE clearing the previous member's nick so
    // handleMemberUpdate doesn't mistake the un-Bungusing for an escape attempt.
    db.setConfig("current_bungus_id", newId);

    const findMember = async (id: string) =>
      guild.members.cache.get(id) ??
      (guild.members.fetch ? await guild.members.fetch(id).catch(() => null) : null);

    if (prevId && prevId !== newId) {
      const prevMember = await findMember(prevId);
      if (prevMember) {
        try {
          await prevMember.setNickname(null);
        } catch {
          // Missing permissions or server owner
        }
      }
    }

    if (!newId) return;

    const newMember = await findMember(newId);
    if (newMember) {
      try {
        await newMember.setNickname("Bungus Jones");
      } catch {
        // Missing permissions or server owner
      }
    }
  }

  private async processTeamResults(
    channel: SchedulerChannel,
    isoYear: number,
    isoWeek: number,
    period: string,
  ): Promise<void> {
    if (db.isSummaryPosted("team_results", period)) return;
    const battle = teams.computeTeamBattle(isoYear, isoWeek, true);
    if (!battle) {
      db.markSummaryPosted("team_results", period);
      return;
    }

    await this.postOnce("team_results", period, async () => {
      const embed = embeds.teamBattleTeaserEmbed(isoYear, isoWeek, battle, true);
      const row = embeds.buildLinkRow([
        {
          label: `Full Week ${isoWeek} Battle Results`,
          emoji: "⚔️",
          url: buildWebUrl(`/teams/${isoYear}-W${pad2(isoWeek)}`),
        },
      ]);
      await channel.send({ embeds: [embed], components: [row] });
      db.saveWeeklyTeamResult(
        isoYear,
        isoWeek,
        battle.winner,
        battle.magma_points,
        battle.ocean_points,
        battle.tiebreaker_used,
      );
      if (battle.winner) {
        const winnerPts =
          battle.winner === "magma" ? battle.magma_points : battle.ocean_points;
        for (const m of battle.members[battle.winner]) {
          if (!db.hasAchievement(m.player_id, "team_champion", period)) {
            db.recordAchievement(m.player_id, "team_champion", period, {
              team: battle.winner,
              points: winnerPts,
            });
          }
        }
      }
    });
  }

  private async processTeamDraft(
    channel: SchedulerChannel,
    currYear: number,
    currWeek: number,
    prevYear: number,
    prevWeek: number,
  ): Promise<void> {
    const currPeriod = `${currYear}-W${pad2(currWeek)}`;
    if (db.isSummaryPosted("team_draft", currPeriod)) return;

    const roster = teams.draftWeeklyTeams(currYear, currWeek, prevYear, prevWeek);
    if (roster.length === 0) {
      await this.runSafely("Clear team roles", () =>
        teams.syncTeamRoles(channel.guild ?? null, []),
      );
      db.markSummaryPosted("team_draft", currPeriod);
      return;
    }

    const posted = await this.postOnce("team_draft", currPeriod, async () => {
      const embed = embeds.teamDraftTeaserEmbed(currYear, currWeek, prevWeek, roster);
      const row = embeds.buildLinkRow([
        {
          label: `View Week ${currWeek} Rosters`,
          emoji: "🧢",
          url: buildWebUrl(`/teams/${currYear}-W${pad2(currWeek)}`, { tab: "draft" }),
        },
      ]);
      await channel.send({ embeds: [embed], components: [row] });
    });

    if (posted) {
      await this.postOnce("team_rules", "initial", async () => {
        const row = embeds.buildLinkRow([
          {
            label: "Open Team Battle & Rules",
            emoji: "⚔️",
            url: buildWebUrl("/teams", { tab: "rules" }),
          },
        ]);
        await channel.send({ embeds: [embeds.teamRulesEmbed()], components: [row] });
      });
      await this.runSafely("Sync team roles", () =>
        teams.syncTeamRoles(channel.guild ?? null, roster),
      );
    }
  }

  private async postMonthlySummary(
    channel: SchedulerChannel,
    year: number,
    month: number,
  ): Promise<void> {
    const monthlyData = db.computeMonthlyScores(year, month);
    const monthlyAchievements = ach.checkMonthlyAchievements(year, month);
    const embed = embeds.monthlyTeaserEmbed(year, month, monthlyData, monthlyAchievements);
    const row = embeds.buildLinkRow([
      {
        label: `Open ${embeds.MONTHS_FULL[month]} Recap`,
        emoji: "🗓️",
        url: buildWebUrl(`/monthly/${pad4(year)}-${pad2(month)}`),
      },
    ]);

    await channel.send({ embeds: [embed], components: [row] });
  }
}
