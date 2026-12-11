import { ChevronDown, ChevronLeft, ChevronRight, Swords, Trophy } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { apiFetch, UnauthorizedError } from "../api";
import { AnimatedNumber } from "../components/AnimatedNumber";
import {
  ClashBattlefieldBackdrop,
  ElementalTeamCardCrest,
  ElementalTugOfWarBar,
} from "../components/ElementalClashArt";
import { RoundPills } from "../components/RoundPills";
import { DayBreakdown, DayTeamBreakdown, MetaResponse, TeamKey, TeamsResponse } from "../types";
import {
  fmtFullDayDate,
  fmtMonthDay,
  fmtShortDay,
  fmtSignedPts,
  shiftIsoWeek,
} from "../utils/format";

type TeamSubTab = "all_week" | "draft" | "rules" | string;

function TeamAttributionCard({
  teamKey,
  breakdown,
  dominant,
  onSelectPlayer,
}: {
  teamKey: TeamKey;
  breakdown: DayTeamBreakdown;
  dominant: boolean;
  onSelectPlayer: (discordId: string) => void;
}) {
  const isMagma = teamKey === "magma";
  const emoji = isMagma ? "🌋" : "🌊";
  const name = isMagma ? "Team Magma" : "Team Ocean";
  const otherName = isMagma ? "Ocean" : "Magma";
  const borderClass = isMagma
    ? "border-red-500/35 bg-gradient-to-b from-red-950/45 to-[#120b0d]/95"
    : "border-sky-500/35 bg-gradient-to-b from-sky-950/45 to-[#09121d]/95";
  const headerAccent = isMagma ? "text-orange-200" : "text-sky-200";

  const playedPlayers = breakdown.players.filter((p) => p.played);
  const absentPlayers = breakdown.players.filter((p) => !p.played);

  return (
    <div className={`overflow-hidden rounded-2xl border ${borderClass} shadow-lg`}>
      <div className="relative flex items-center justify-between overflow-hidden border-b border-white/10 px-4 py-3">
        <ElementalTeamCardCrest teamKey={teamKey} dominant={dominant} />
        <div className="relative z-10">
          <div className={`flex items-center gap-1.5 text-sm font-bold ${headerAccent}`}>
            <span>{emoji}</span>
            <span>{name}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-300">
            {breakdown.played} of {breakdown.roster_size} played
            {breakdown.avg !== null ? ` · Avg ${breakdown.avg.toFixed(1)}` : ""}
          </div>
        </div>
        <div
          className={`relative z-10 font-mono text-base font-bold tabular-nums drop-shadow ${
            breakdown.total > 0
              ? "text-emerald-300"
              : breakdown.total < 0
                ? "text-rose-300"
                : "text-slate-300"
          }`}
        >
          {fmtSignedPts(breakdown.total)} pts
        </div>
      </div>

      {breakdown.team_avg_bonus > 0 && (
        <div
          className={`border-b border-white/8 px-4 py-2 text-xs font-semibold ${
            isMagma ? "bg-orange-500/12 text-orange-100" : "bg-sky-500/12 text-sky-100"
          }`}
        >
          ★ Team Bonus:{" "}
          {breakdown.team_avg_bonus === 500
            ? `Beat ${otherName}'s daily avg`
            : "Tied daily avg"}{" "}
          <span className="font-mono text-emerald-300">
            (+{breakdown.team_avg_bonus})
          </span>
        </div>
      )}

      {playedPlayers.length === 0 && absentPlayers.length === 0 ? (
        <div className="px-4 py-5 text-center text-xs text-slate-400">No players on roster.</div>
      ) : (
        <div className="divide-y divide-white/8">
          {playedPlayers.map((player) => (
            <button
              key={player.discord_id}
              type="button"
              onClick={() => onSelectPlayer(player.discord_id)}
              className="flex w-full flex-col gap-1.5 px-3.5 py-2.5 text-left transition hover:bg-white/[0.04] active:bg-white/[0.06]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-semibold text-[#f4efe2]">
                    {player.username}
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs font-bold text-emerald-200 tabular-nums">
                    {player.final_score}
                  </span>
                  {player.joined_midweek && (
                    <span className="rounded bg-white/8 px-1.5 py-0.5 text-[9px] font-medium text-slate-300">
                      latecomer
                    </span>
                  )}
                </div>
                <span
                  className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                    player.net_points > 0
                      ? "text-emerald-300"
                      : player.net_points < 0
                        ? "text-rose-300"
                        : "text-slate-400"
                  }`}
                >
                  {fmtSignedPts(player.net_points)} pts
                </span>
              </div>

              {player.rounds && (
                <RoundPills rounds={player.rounds} roundEmojis={player.round_emojis} compact />
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {player.chips.length > 0 ? (
                  player.chips.map((chip, idx) => (
                    <span
                      key={idx}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        chip.points >= 0
                          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                          : "border-rose-400/35 bg-rose-500/15 text-rose-200"
                      }`}
                    >
                      <span>{fmtSignedPts(chip.points)}</span>
                      <span className="font-sans">{chip.label}</span>
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] italic text-slate-400">
                    helped team avg
                  </span>
                )}
              </div>
            </button>
          ))}

          {absentPlayers.map((player) => (
            <button
              key={player.discord_id}
              type="button"
              onClick={() => onSelectPlayer(player.discord_id)}
              className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs text-slate-400 opacity-75 transition hover:bg-white/[0.03]"
            >
              <span className="truncate">
                ◌ {player.username}
                {player.joined_midweek ? " (latecomer)" : ""}
              </span>
              <span className="shrink-0 italic text-slate-500">Did not play</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TeamBattleView({
  weekParam,
  initialQuery,
  meta,
  onNavigate,
  onUnauthorized,
}: {
  weekParam: string | null;
  initialQuery: URLSearchParams;
  meta: MetaResponse;
  onNavigate: (path: string) => void;
  onUnauthorized: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TeamsResponse | null>(null);
  const [subTab, setSubTab] = useState<TeamSubTab>("all_week");
  const [bonusesOpen, setBonusesOpen] = useState(false);

  const dayQuery = initialQuery.get("day");
  const tabQuery = initialQuery.get("tab");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const endpoint = weekParam
      ? `/api/teams?week=${encodeURIComponent(weekParam)}`
      : "/api/teams";

    apiFetch<TeamsResponse>(endpoint)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);

        if (tabQuery === "draft") {
          setSubTab("draft");
        } else if (tabQuery === "rules") {
          setSubTab("rules");
        } else if (tabQuery === "week") {
          setSubTab("all_week");
        } else if (
          dayQuery &&
          res.allWeekDays.some((d) => d.game_date === dayQuery)
        ) {
          setSubTab(dayQuery);
        } else {
          const playedDays = res.allWeekDays.filter(
            (d) => d.teams.magma.played + d.teams.ocean.played > 0,
          );
          if (playedDays.length > 0) {
            setSubTab(playedDays[playedDays.length - 1].game_date);
          } else if (res.allWeekDays.length > 0) {
            setSubTab(res.allWeekDays[0].game_date);
          } else {
            setSubTab("rules");
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof UnauthorizedError) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load team battle");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [weekParam, dayQuery, tabQuery]);

  const teamWeeks = useMemo(
    () => meta.availableWeeks.filter((w) => w.hasTeams).map((w) => w.period),
    [meta.availableWeeks],
  );
  const activePeriod = data?.period ?? weekParam ?? meta.latestTeamWeek ?? meta.currentWeek.period;
  const weekIdx = teamWeeks.indexOf(activePeriod);

  const stepTeamWeek = (dir: -1 | 1) => {
    if (weekIdx !== -1) {
      const target = teamWeeks[weekIdx - dir];
      if (target) {
        onNavigate(`/teams/${target}`);
        return;
      }
    }
    const [y, w] = activePeriod.split("-W").map(Number);
    onNavigate(`/teams/${shiftIsoWeek(y, w, dir)}`);
  };

  const canPrevWeek =
    weekIdx !== -1
      ? weekIdx < teamWeeks.length - 1
      : teamWeeks.length > 0 && activePeriod > teamWeeks[teamWeeks.length - 1];
  const canNextWeek =
    weekIdx !== -1
      ? weekIdx > 0
      : teamWeeks.length > 0 && activePeriod < teamWeeks[0];

  const selectPlayer = (discordId: string) => {
    onNavigate(`/player/${encodeURIComponent(discordId)}`);
  };

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-40 animate-pulse rounded-2xl border border-white/10 bg-white/[0.05]" />
        <div className="h-12 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
        <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-950/30 p-5 text-center text-sm text-rose-200">
        {error ?? "Unable to load Team Battle"}
      </div>
    );
  }

  const battle = data.battle;
  const mPts = battle?.magma_points ?? 0;
  const oPts = battle?.ocean_points ?? 0;
  const mCount = battle?.members.magma.length ?? 0;
  const oCount = battle?.members.ocean.length ?? 0;
  const weekLeader: "magma" | "ocean" | "tie" =
    mPts > oPts ? "magma" : oPts > mPts ? "ocean" : "tie";

  const baseShift = Math.min(mPts, oPts, 0);
  const mBarWeight = mPts - baseShift + 200;
  const oBarWeight = oPts - baseShift + 200;
  const magmaPct = Math.max(12, Math.min(88, (mBarWeight / (mBarWeight + oBarWeight)) * 100));

  const selectedDay: DayBreakdown | undefined = data.allWeekDays.find(
    (d) => d.game_date === subTab,
  );

  return (
    <div className="pb-4">
      <div className="rounded-2xl border border-white/15 bg-[#0f111c]/85 p-3.5 backdrop-blur-md shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => stepTeamWeek(-1)}
            disabled={!canPrevWeek}
            aria-label="Previous team battle week"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200 disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="text-center">
            <div className="flex items-center justify-center gap-2">
              <h2 className="font-display text-sm font-bold tracking-wide text-[#f4efe2]">
                ⚔️ Week {data.isoWeek} Team Battle
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  data.isFinal
                    ? "border border-amber-400/40 bg-amber-500/15 text-amber-200"
                    : "border border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                {data.isFinal ? "Final" : "Live"}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {fmtMonthDay(data.startDate)} – {fmtMonthDay(data.endDate)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => stepTeamWeek(1)}
            disabled={!canNextWeek}
            aria-label="Next team battle week"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200 disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {battle ? (
          <>
            <div className="relative mt-4 overflow-hidden rounded-xl border border-white/10 bg-[#090b12]/70 px-2.5 py-3.5">
              <ClashBattlefieldBackdrop leader={weekLeader} />
              <div className="relative z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <div className="rounded-xl border border-red-500/40 bg-[#180909]/72 px-2.5 py-2.5 text-center backdrop-blur-[2px]">
                  <div className="text-xs font-bold text-orange-200">🌋 Team Magma</div>
                  <div className="mt-1 font-mono text-2xl font-extrabold text-white drop-shadow">
                    <AnimatedNumber value={mPts} />
                  </div>
                  <div className="mt-0.5 text-[11px] text-orange-200/80">
                    {mCount} {mCount === 1 ? "player" : "players"}
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center px-1">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d4a853]/65 bg-[#15121e]/92 text-[#f7d88a] shadow-[0_0_22px_rgba(212,168,83,0.42)]">
                    <Swords className="h-5 w-5" />
                  </div>
                  <span className="mt-1 rounded bg-black/50 px-1.5 py-0.5 font-display text-[10px] font-bold tracking-widest text-[#d4a853]">
                    VS
                  </span>
                </div>

                <div className="rounded-xl border border-sky-500/40 bg-[#071524]/72 px-2.5 py-2.5 text-center backdrop-blur-[2px]">
                  <div className="text-xs font-bold text-sky-200">🌊 Team Ocean</div>
                  <div className="mt-1 font-mono text-2xl font-extrabold text-white drop-shadow">
                    <AnimatedNumber value={oPts} />
                  </div>
                  <div className="mt-0.5 text-[11px] text-sky-200/80">
                    {oCount} {oCount === 1 ? "player" : "players"}
                  </div>
                </div>
              </div>
            </div>

            <ElementalTugOfWarBar magmaPct={magmaPct} leader={weekLeader} />
            <div className="mt-2.5 text-center text-xs font-semibold text-slate-200">
              {battle.total_games === 0
                ? "No games posted yet this week — first scores are on the clock!"
                : battle.winner
                  ? `🏆 ${battle.winner === "magma" ? "🌋 Team Magma" : "🌊 Team Ocean"} ${
                      data.isFinal ? "wins" : "leads"
                    } ${Math.max(mPts, oPts).toLocaleString("en-US")} to ${Math.min(
                      mPts,
                      oPts,
                    ).toLocaleString("en-US")}${
                      battle.tiebreaker_used ? " (week avg tiebreaker)" : ""
                    }`
                  : `🤝 Tied at ${mPts.toLocaleString("en-US")}!`}
            </div>
          </>
        ) : (
          <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-5 text-center text-xs text-slate-300">
            No teams have been drafted for Week {data.isoWeek} yet. Teams are snake-drafted every
            Monday at 7:00 AM MT.
          </div>
        )}
      </div>

      {battle && (
        <div className="mt-3 overflow-hidden rounded-2xl border border-[#d4a853]/30 bg-[#10121e]/90">
          <button
            type="button"
            onClick={() => setBonusesOpen((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#f7d88a]">
                <Trophy className="h-3.5 w-3.5 text-[#d4a853]" />
                <span>
                  {data.isFinal
                    ? "Weekly Bonuses"
                    : "Weekly Bonuses (Current Standings)"}
                </span>
              </div>
              {!data.isFinal && (
                <div className="mt-0.5 text-[10px] text-slate-400">
                  Preview only — added to the score once the week ends
                </div>
              )}
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                bonusesOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          <AnimatePresence initial={false}>
            {bonusesOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden border-t border-white/10"
              >
                <div className="divide-y divide-white/8 px-3.5 py-1.5 text-xs">
                  {battle.bonuses.map((b) => {
                    let statusText = "No games yet";
                    if (b.outcome !== "none") {
                      if (b.key === "team_avg" || b.key === "clutch_r5") {
                        const mV = (b.magma_val ?? 0).toFixed(1);
                        const oV = (b.ocean_val ?? 0).toFixed(1);
                        statusText =
                          b.outcome === "tie"
                            ? `Tied (${mV} vs ${oV})`
                            : `${b.outcome === "magma" ? "🌋" : "🌊"} ${
                                b.outcome === "magma" ? mV : oV
                              } vs ${b.outcome === "magma" ? oV : mV}`;
                      } else if (b.key === "high_game") {
                        const h =
                          b.outcome === "ocean" ? b.ocean_holder : b.magma_holder;
                        statusText =
                          b.outcome === "tie"
                            ? `Tied at ${h?.final_score ?? ""}`
                            : `${b.outcome === "magma" ? "🌋" : "🌊"} ${h?.username ?? ""} (${
                                h?.final_score ?? ""
                              })`;
                      } else if (b.detail && b.detail.holders.length > 0) {
                        const holderStr = b.detail.holders
                          .map(
                            (h) =>
                              `${h.team === "magma" ? "🌋" : "🌊"} ${h.username} (${b.detail?.score} ${fmtShortDay(
                                h.game_date,
                              )})`,
                          )
                          .join(", ");
                        statusText = holderStr;
                      }
                    }

                    return (
                      <div key={b.key} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#f4efe2]">
                            {b.emoji} {b.label}{" "}
                            <span
                              className={`font-mono text-[11px] ${
                                b.weight > 0 ? "text-emerald-300" : "text-rose-300"
                              }`}
                            >
                              ({fmtSignedPts(b.weight)})
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-slate-400">{statusText}</div>
                        </div>
                        {data.isFinal && b.outcome !== "none" && (
                          <div className="shrink-0 font-mono text-[11px] font-bold">
                            {b.outcome === "tie"
                              ? `${fmtSignedPts(b.magma_pts)} each`
                              : b.outcome === "magma"
                                ? `🌋 ${fmtSignedPts(b.magma_pts)}`
                                : `🌊 ${fmtSignedPts(b.ocean_pts)}`}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {data.allWeekDays.map((day) => {
          const active = subTab === day.game_date;
          const hasGames = day.teams.magma.played + day.teams.ocean.played > 0;
          return (
            <button
              key={day.game_date}
              type="button"
              onClick={() => setSubTab(day.game_date)}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-[#d4a853]/60 bg-[#d4a853]/20 text-[#f7d88a]"
                  : hasGames
                    ? "border-white/15 bg-white/[0.06] text-slate-200"
                    : "border-white/8 bg-white/[0.02] text-slate-500"
              }`}
            >
              {fmtShortDay(day.game_date)}
              {hasGames && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />}
            </button>
          );
        })}
        {battle && (
          <>
            <button
              type="button"
              onClick={() => setSubTab("all_week")}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                subTab === "all_week"
                  ? "border-[#d4a853]/60 bg-[#d4a853]/20 text-[#f7d88a]"
                  : "border-white/12 bg-white/[0.05] text-slate-300"
              }`}
            >
              All Week
            </button>
            <button
              type="button"
              onClick={() => setSubTab("draft")}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                subTab === "draft"
                  ? "border-[#d4a853]/60 bg-[#d4a853]/20 text-[#f7d88a]"
                  : "border-white/12 bg-white/[0.05] text-slate-300"
              }`}
            >
              🧢 Draft
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setSubTab("rules")}
          className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
            subTab === "rules"
              ? "border-[#d4a853]/60 bg-[#d4a853]/20 text-[#f7d88a]"
              : "border-white/12 bg-white/[0.05] text-slate-300"
          }`}
        >
          📜 Rules
        </button>
      </div>

      <div className="mt-3">
        {selectedDay && battle && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-white/12 bg-[#0e111b]/90 px-4 py-3">
              <div className="font-display text-xs font-bold tracking-wider text-[#d4a853] uppercase">
                📅 {fmtFullDayDate(selectedDay.game_date)}
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className="text-orange-200">
                  🌋 <strong>{fmtSignedPts(selectedDay.teams.magma.total)}</strong> pts (
                  {selectedDay.teams.magma.played}/{selectedDay.teams.magma.roster_size}
                  {selectedDay.teams.magma.avg !== null
                    ? ` · ${selectedDay.teams.magma.avg.toFixed(1)} avg`
                    : ""}
                  )
                </span>
                <span className="text-sky-200">
                  🌊 <strong>{fmtSignedPts(selectedDay.teams.ocean.total)}</strong> pts (
                  {selectedDay.teams.ocean.played}/{selectedDay.teams.ocean.roster_size}
                  {selectedDay.teams.ocean.avg !== null
                    ? ` · ${selectedDay.teams.ocean.avg.toFixed(1)} avg`
                    : ""}
                  )
                </span>
              </div>
            </div>

            <TeamAttributionCard
              teamKey="magma"
              breakdown={selectedDay.teams.magma}
              dominant={selectedDay.teams.magma.total >= selectedDay.teams.ocean.total}
              onSelectPlayer={selectPlayer}
            />
            <TeamAttributionCard
              teamKey="ocean"
              breakdown={selectedDay.teams.ocean}
              dominant={selectedDay.teams.ocean.total >= selectedDay.teams.magma.total}
              onSelectPlayer={selectPlayer}
            />
          </div>
        )}

        {subTab === "all_week" && battle && (
          <div className="space-y-3">
            <div className="divide-y divide-white/8 overflow-hidden rounded-2xl border border-white/12 bg-[#0e111b]/90">
              {data.allWeekDays.map((day) => {
                const played = day.teams.magma.played + day.teams.ocean.played;
                return (
                  <button
                    key={day.game_date}
                    type="button"
                    onClick={() => setSubTab(day.game_date)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-white/[0.04]"
                  >
                    <div>
                      <div className="text-xs font-bold text-[#f4efe2]">
                        {fmtFullDayDate(day.game_date)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {played > 0
                          ? `🌋 ${day.teams.magma.played}/${day.teams.magma.roster_size} · 🌊 ${day.teams.ocean.played}/${day.teams.ocean.roster_size} played`
                          : "No games posted"}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs font-bold">
                      <span className="text-orange-200">
                        🌋 {fmtSignedPts(day.teams.magma.total)}
                      </span>
                      <span className="text-sky-200">
                        🌊 {fmtSignedPts(day.teams.ocean.total)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {(["magma", "ocean"] as const).map((k) => {
              const rows = data.weekPlayerSummary[k];
              const isMagma = k === "magma";
              return (
                <div
                  key={k}
                  className={`overflow-hidden rounded-2xl border ${
                    isMagma
                      ? "border-red-500/30 bg-red-950/30"
                      : "border-sky-500/30 bg-sky-950/30"
                  }`}
                >
                  <div className="relative overflow-hidden border-b border-white/10 px-4 py-2.5 text-xs font-bold text-[#f4efe2]">
                    <ElementalTeamCardCrest
                      teamKey={k}
                      dominant={weekLeader === k || weekLeader === "tie"}
                    />
                    <span className="relative z-10">
                      {isMagma ? "🌋 Team Magma" : "🌊 Team Ocean"} — Week Individual
                      Contributions ({rows.length})
                    </span>
                  </div>
                  <div className="divide-y divide-white/8">
                    {rows.map((p) => (
                      <button
                        key={p.discord_id}
                        type="button"
                        onClick={() => selectPlayer(p.discord_id)}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs hover:bg-white/[0.04]"
                      >
                        <div>
                          <div className="font-semibold text-[#f4efe2]">{p.username}</div>
                          <div className="text-[11px] text-slate-400">
                            {p.games_played}g
                            {p.avg_score !== null ? ` · ${p.avg_score.toFixed(1)} avg` : ""}
                            {p.best_score !== null ? ` · ${p.best_score} best` : ""}
                          </div>
                        </div>
                        <div
                          className={`font-mono font-bold ${
                            p.total_net_points > 0
                              ? "text-emerald-300"
                              : p.total_net_points < 0
                                ? "text-rose-300"
                                : "text-slate-400"
                          }`}
                        >
                          {fmtSignedPts(p.total_net_points)} pts
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {subTab === "draft" && battle && (
          <div className="space-y-3">
            {(["magma", "ocean"] as const).map((k) => {
              const members = battle.members[k];
              const isMagma = k === "magma";
              const drafted = members.filter((m) => m.draft_avg > 0);
              const avg =
                drafted.length > 0
                  ? drafted.reduce((s, m) => s + m.draft_avg, 0) / drafted.length
                  : 0;
              return (
                <div
                  key={k}
                  className={`overflow-hidden rounded-2xl border ${
                    isMagma
                      ? "border-red-500/35 bg-red-950/35"
                      : "border-sky-500/35 bg-sky-950/35"
                  }`}
                >
                  <div className="relative flex items-center justify-between overflow-hidden border-b border-white/10 px-4 py-3">
                    <ElementalTeamCardCrest
                      teamKey={k}
                      dominant={weekLeader === k || weekLeader === "tie"}
                    />
                    <div className="relative z-10 text-sm font-bold text-[#f4efe2]">
                      {isMagma ? "🌋 Team Magma" : "🌊 Team Ocean"} ({members.length})
                    </div>
                    <div className="relative z-10 font-mono text-xs text-slate-200">
                      Draft Avg {avg.toFixed(1)}
                    </div>
                  </div>
                  <div className="divide-y divide-white/8">
                    {members.map((m) => (
                      <button
                        key={m.discord_id}
                        type="button"
                        onClick={() => selectPlayer(m.discord_id)}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs hover:bg-white/[0.04]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-400">
                            {m.draft_rank !== null ? `#${m.draft_rank}` : "NEW"}
                          </span>
                          <span className="font-semibold text-[#f4efe2]">{m.username}</span>
                        </div>
                        <span className="font-mono text-slate-300">
                          {m.joined_midweek === 1
                            ? "Mid-week"
                            : `${m.draft_avg.toFixed(1)} avg`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {subTab === "rules" && (
          <div className="space-y-3 text-xs text-slate-200">
            <div className="rounded-2xl border border-white/12 bg-[#0e111b]/90 p-4">
              <h3 className="font-display text-xs font-bold tracking-wider text-[#d4a853] uppercase">
                ⚡ Daily Points (Earned Every Day)
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-slate-300">
                <li>
                  • Beat other team&apos;s daily avg:{" "}
                  <strong className="text-emerald-300">
                    +{data.rules.dailyWeights.dailyAvgWin}
                  </strong>{" "}
                  (+{Math.trunc(data.rules.dailyWeights.dailyAvgWin / 2)} each on tie)
                </li>
                <li>
                  • Daily Top 3 players:{" "}
                  <strong className="text-emerald-300">
                    +{data.rules.dailyWeights.dailyTop3.join(" / +")}
                  </strong>{" "}
                  (ties split)
                </li>
                <li>
                  • Every perfect 100 round:{" "}
                  <strong className="text-emerald-300">
                    +{data.rules.dailyWeights.perfectRound}
                  </strong>
                </li>
                <li>
                  • 950+ games:{" "}
                  <strong className="text-emerald-300">
                    +{data.rules.dailyWeights.score950}
                  </strong>{" "}
                  (
                  <strong className="text-emerald-300">
                    +{data.rules.dailyWeights.score1000}
                  </strong>{" "}
                  for 1000)
                </li>
                <li>
                  • Worst score of the day:{" "}
                  <strong className="text-rose-300">{data.rules.dailyWeights.dailyBungus}</strong>
                </li>
                <li>
                  • Fumbles:{" "}
                  <strong className="text-rose-300">{data.rules.dailyWeights.fumble}</strong> each
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-white/12 bg-[#0e111b]/90 p-4">
              <h3 className="font-display text-xs font-bold tracking-wider text-[#d4a853] uppercase">
                🏆 Weekly Bonuses (Awarded at Week&apos;s End)
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-slate-300">
                <li>
                  • Best team average:{" "}
                  <strong className="text-emerald-300">
                    +{data.rules.weeklyWeights.teamAvg.toLocaleString("en-US")}
                  </strong>
                </li>
                <li>
                  • Highest single game:{" "}
                  <strong className="text-emerald-300">
                    +{data.rules.weeklyWeights.highGame.toLocaleString("en-US")}
                  </strong>
                </li>
                <li>
                  • Best Round 5 average:{" "}
                  <strong className="text-emerald-300">
                    +{data.rules.weeklyWeights.clutchR5.toLocaleString("en-US")}
                  </strong>
                </li>
                <li>
                  • Worst game of the week:{" "}
                  <strong className="text-rose-300">{data.rules.weeklyWeights.weeklyBungus}</strong>
                </li>
                <li>
                  • Worst single round:{" "}
                  <strong className="text-rose-300">{data.rules.weeklyWeights.lostBud}</strong>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-white/12 bg-[#0e111b]/90 p-4">
              <h3 className="font-display text-xs font-bold tracking-wider text-[#d4a853] uppercase">
                🧢 Monday Snake Draft &amp; Latecomers
              </h3>
              <p className="mt-2 leading-relaxed text-slate-300">
                Every Monday at 7:00 AM MT, players who posted at least 1 score the prior week are
                ranked by Drop-2 average and snake-drafted (1→🌋, 2→🌊, 3→🌊, 4→🌋…). Mid-week
                newcomers auto-join the smaller or underdog team on their first paste. Missed days
                do not penalize team averages.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
