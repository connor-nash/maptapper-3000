import { ChevronDown, ChevronLeft, ChevronRight, Compass, MapPin, ShieldAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { apiFetch, UnauthorizedError } from "../api";
import { AnimatedNumber } from "../components/AnimatedNumber";
import {
  CartoucheCard,
  KrakenTentacles,
  MarinersCompassRose,
  PodiumSeaRoute,
  SailingShipDivider,
  WaxSealRank,
} from "../components/NauticalArt";
import { RoundPills, SexiestMarker, TeamBadge } from "../components/RoundPills";
import {
  AllTimeResponse,
  DailyResponse,
  HandicapResponse,
  MetaResponse,
  MonthlyResponse,
  TeamKey,
  WeeklyResponse,
} from "../types";
import {
  addIsoDays,
  fmtFullDayDate,
  fmtMonthDay,
  fmtMonthYear,
  fmtShortDay,
  fmtShortDayDate,
  shiftIsoWeek,
  shiftMonth,
} from "../utils/format";

export type BoardTab = "daily" | "weekly" | "monthly" | "alltime" | "handicap";

const TAB_ITEMS: { key: BoardTab; label: string }[] = [
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "alltime", label: "All-Time" },
  { key: "handicap", label: "♿ Handicap" },
];

interface PodiumItem {
  rank: number;
  discordId: string;
  username: string;
  team: TeamKey | null;
  value: number;
  decimals?: number;
  sublabel: string;
}

function PodiumSpotlight({
  items,
  onSelectPlayer,
  sexiestDiscordId,
}: {
  items: PodiumItem[];
  onSelectPlayer: (discordId: string) => void;
  sexiestDiscordId: string | null;
}) {
  if (items.length === 0) return null;
  const first = items[0];
  const second = items[1];
  const third = items[2];

  const ordered = [
    second ? { item: second, place: 2 } : null,
    first ? { item: first, place: 1 } : null,
    third ? { item: third, place: 3 } : null,
  ].filter((x): x is { item: PodiumItem; place: 1 | 2 | 3 } => x !== null);

  return (
    <div className="mt-4">
      <div className="grid grid-cols-3 items-end gap-2 px-0.5">
        {ordered.map(({ item, place }) => {
          const isFirst = place === 1;
          const heightClass = isFirst ? "pt-3.5 pb-3" : place === 2 ? "pt-2.5 pb-2.5" : "pt-2 pb-2";

          return (
            <motion.button
              key={`${place}-${item.discordId}`}
              type="button"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 26, delay: place * 0.05 }}
              onClick={() => onSelectPlayer(item.discordId)}
              className={`block w-full text-center transition active:scale-[0.97] ${
                ordered.length === 1 ? "col-start-2" : ""
              }`}
            >
              <CartoucheCard
                variant={isFirst ? "gold" : "vellum"}
                className={`flex flex-col items-center px-2 ${heightClass}`}
              >
                <WaxSealRank rank={place} size={isFirst ? "md" : "sm"} />
                <div className="mt-1.5 flex max-w-full items-center gap-1">
                  {item.team && <TeamBadge team={item.team} compact />}
                  <span className="truncate text-xs font-semibold text-[#f4ead5]">
                    {item.username}<SexiestMarker active={sexiestDiscordId === item.discordId} />
                  </span>
                </div>
                <div
                  className={`mt-1 font-mono font-bold tracking-tight ${
                    isFirst ? "text-xl text-[#f7d88a]" : "text-base text-emerald-300"
                  }`}
                >
                  <AnimatedNumber value={item.value} decimals={item.decimals ?? 0} />
                </div>
                <div className="mt-0.5 text-[10px] font-medium tracking-wide text-[#baa98c]">
                  {item.sublabel}
                </div>
              </CartoucheCard>
            </motion.button>
          );
        })}
      </div>
      <PodiumSeaRoute />
    </div>
  );
}

function PeriodStepper({
  title,
  subtitle,
  compassHeading,
  canPrev,
  canNext,
  showLatest,
  onPrev,
  onNext,
  onLatest,
}: {
  title: string;
  subtitle: string;
  compassHeading: number;
  canPrev: boolean;
  canNext: boolean;
  showLatest: boolean;
  onPrev: () => void;
  onNext: () => void;
  onLatest: () => void;
}) {
  return (
    <CartoucheCard className="mt-3 p-3.5">
      <div className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 opacity-15">
        <MarinersCompassRose heading={compassHeading} size={92} />
      </div>
      <div className="relative z-10 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onPrev}
          disabled={!canPrev}
          aria-label="Previous period"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#d8aa5b]/30 bg-[#1a130c]/90 text-[#f4ead5] transition hover:border-[#f2d28b]/55 disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="flex items-center justify-center gap-1.5">
            <h2 className="font-display truncate text-base font-bold tracking-wide text-[#f4ead5]">
              {title}
            </h2>
            {showLatest && (
              <button
                type="button"
                onClick={onLatest}
                className="rounded-full border border-[#f2d28b]/45 bg-[#d8aa5b]/20 px-2 py-0.5 text-[10px] font-bold text-[#fae5ad]"
              >
                Latest
              </button>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[#c7b89c]">{subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onNext}
          disabled={!canNext}
          aria-label="Next period"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#d8aa5b]/30 bg-[#1a130c]/90 text-[#f4ead5] transition hover:border-[#f2d28b]/55 disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </CartoucheCard>
  );
}

export function BoardsView({
  board,
  param,
  meta,
  compassHeading,
  onNavigate,
  onUnauthorized,
}: {
  board: BoardTab;
  param: string | null;
  meta: MetaResponse;
  compassHeading: number;
  onNavigate: (path: string) => void;
  onUnauthorized: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [daily, setDaily] = useState<DailyResponse | null>(null);
  const [weekly, setWeekly] = useState<WeeklyResponse | null>(null);
  const [monthly, setMonthly] = useState<MonthlyResponse | null>(null);
  const [allTime, setAllTime] = useState<AllTimeResponse | null>(null);
  const [handicap, setHandicap] = useState<HandicapResponse | null>(null);
  const [expandedWeeklyId, setExpandedWeeklyId] = useState<string | null>(null);
  const [allTimeMode, setAllTimeMode] = useState<"best" | "shame">("best");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const endpoint = (() => {
      if (board === "daily") {
        return param ? `/api/daily?date=${encodeURIComponent(param)}` : "/api/daily";
      }
      if (board === "weekly") {
        return param ? `/api/weekly?week=${encodeURIComponent(param)}` : "/api/weekly";
      }
      if (board === "monthly") {
        return param ? `/api/monthly?month=${encodeURIComponent(param)}` : "/api/monthly";
      }
      if (board === "handicap") {
        return param ? `/api/handicap?date=${encodeURIComponent(param)}` : "/api/handicap";
      }
      return "/api/alltime";
    })();

    apiFetch<unknown>(endpoint)
      .then((res) => {
        if (cancelled) return;
        if (board === "daily") setDaily(res as DailyResponse);
        else if (board === "weekly") setWeekly(res as WeeklyResponse);
        else if (board === "monthly") setMonthly(res as MonthlyResponse);
        else if (board === "handicap") setHandicap(res as HandicapResponse);
        else setAllTime(res as AllTimeResponse);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof UnauthorizedError) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load leaderboard");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [board, param]);

  const selectPlayer = (discordId: string) => {
    onNavigate(`/player/${encodeURIComponent(discordId)}`);
  };

  const activeDate =
    board === "daily"
      ? (daily?.gameDate ?? param ?? meta.latestDate)
      : (handicap?.gameDate ?? param ?? meta.latestDate);
  const availDates = meta.availableDates;
  const dateIdx = availDates.indexOf(activeDate);

  const stepDate = (dir: -1 | 1) => {
    if (dateIdx !== -1) {
      const target = availDates[dateIdx - dir];
      if (target) {
        onNavigate(`/${board}/${target}`);
        return;
      }
    }
    const fallback = addIsoDays(activeDate, dir);
    onNavigate(`/${board}/${fallback}`);
  };

  const canPrevDate =
    dateIdx !== -1
      ? dateIdx < availDates.length - 1
      : availDates.length === 0 || activeDate > availDates[availDates.length - 1];
  const canNextDate = dateIdx !== -1 ? dateIdx > 0 : activeDate < meta.today;

  const activeWeekPeriod = weekly?.period ?? param ?? meta.currentWeek.period;
  const availWeekPeriods = meta.availableWeeks.map((w) => w.period);
  const weekIdx = availWeekPeriods.indexOf(activeWeekPeriod);
  const stepWeek = (dir: -1 | 1) => {
    if (weekIdx !== -1) {
      const target = availWeekPeriods[weekIdx - dir];
      if (target) {
        onNavigate(`/weekly/${target}`);
        return;
      }
    }
    const [y, w] = activeWeekPeriod.split("-W").map(Number);
    onNavigate(`/weekly/${shiftIsoWeek(y, w, dir)}`);
  };
  const canPrevWeek =
    weekIdx !== -1
      ? weekIdx < availWeekPeriods.length - 1
      : availWeekPeriods.length > 0 && activeWeekPeriod > availWeekPeriods[availWeekPeriods.length - 1];
  const canNextWeek = weekIdx !== -1 ? weekIdx > 0 : activeWeekPeriod < meta.currentWeek.period;

  const activeMonthPeriod = monthly?.period ?? param ?? meta.currentMonth.period;
  const availMonthPeriods = meta.availableMonths.map((m) => m.period);
  const monthIdx = availMonthPeriods.indexOf(activeMonthPeriod);
  const stepMonth = (dir: -1 | 1) => {
    if (monthIdx !== -1) {
      const target = availMonthPeriods[monthIdx - dir];
      if (target) {
        onNavigate(`/monthly/${target}`);
        return;
      }
    }
    const [y, m] = activeMonthPeriod.split("-").map(Number);
    onNavigate(`/monthly/${shiftMonth(y, m, dir)}`);
  };
  const canPrevMonth =
    monthIdx !== -1
      ? monthIdx < availMonthPeriods.length - 1
      : availMonthPeriods.length > 0 && activeMonthPeriod > availMonthPeriods[availMonthPeriods.length - 1];
  const canNextMonth = monthIdx !== -1 ? monthIdx > 0 : activeMonthPeriod < meta.currentMonth.period;

  return (
    <div className="pb-4">
      <div className="vellum-panel flex gap-1 overflow-x-auto rounded-2xl border p-1.5 backdrop-blur-md no-scrollbar">
        {TAB_ITEMS.map((item) => {
          const active = board === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onNavigate(`/${item.key}`)}
              className={`relative shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                active ? "text-[#140e07]" : "text-[#d9cdb7] hover:text-[#f4ead5]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="boards-tab-pill"
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#f2d28b] to-[#d8aa5b] shadow-[0_2px_10px_rgba(216,170,91,0.35)]"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="mt-6 space-y-3">
          <div className="h-20 animate-pulse rounded-2xl border border-[#d8aa5b]/20 bg-[#251c12]/60" />
          <div className="h-32 animate-pulse rounded-2xl border border-[#d8aa5b]/20 bg-[#251c12]/60" />
          <div className="h-48 animate-pulse rounded-2xl border border-[#d8aa5b]/20 bg-[#251c12]/60" />
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl border border-rose-500/30 bg-rose-950/35 p-5 text-center text-sm text-rose-200">
          {error}
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {board === "daily" && daily && (
            <motion.div
              key={`daily-${daily.gameDate}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <PeriodStepper
                title={`MapTap Daily — ${fmtShortDayDate(daily.gameDate)}`}
                subtitle={
                  daily.scores.length > 0
                    ? `${daily.scores.length} ${daily.scores.length === 1 ? "player" : "players"} · Group Avg ${daily.highlights?.group_avg.toFixed(0) ?? "—"}`
                    : `${fmtFullDayDate(daily.gameDate)} · No scores posted`
                }
                compassHeading={compassHeading}
                canPrev={canPrevDate}
                canNext={canNextDate}
                showLatest={daily.gameDate !== meta.latestDate}
                onPrev={() => stepDate(-1)}
                onNext={() => stepDate(1)}
                onLatest={() => onNavigate("/daily")}
              />

              {daily.scores.length === 0 ? (
                <CartoucheCard className="mt-4 p-7 text-center">
                  <MapPin className="mx-auto h-8 w-8 text-[#d8aa5b]/75" />
                  <p className="mt-2 text-sm font-medium text-[#f4ead5]">
                    No scores on record for {fmtShortDayDate(daily.gameDate)}.
                  </p>
                  <p className="mt-1 text-xs text-[#baa98c]">
                    Paste your share in Discord after playing at maptap.gg!
                  </p>
                </CartoucheCard>
              ) : (
                <>
                  <PodiumSpotlight
                    items={daily.scores.slice(0, 3).map((s) => ({
                      rank: s.rank,
                      discordId: s.discordId,
                      username: s.username,
                      team: s.team,
                      value: s.finalScore,
                      sublabel: `#${s.rank} today`,
                    }))}
                    onSelectPlayer={selectPlayer}
                    sexiestDiscordId={meta.sexiestDiscordId}
                  />

                  {daily.twinsies.length > 0 && (
                    <CartoucheCard variant="gold" className="mt-3 px-4 py-3 text-xs text-[#fae5ad]">
                      <span className="font-bold">👯 Twinsies:</span>{" "}
                      {daily.twinsies
                        .map(
                          (t) =>
                            `${t.players.map((p) => p.username).join(" & ")} both scored ${t.score}`,
                        )
                        .join(" · ")}
                    </CartoucheCard>
                  )}

                  {daily.highlights && (
                    <CartoucheCard scaleBar className="mt-4">
                      <div className="p-4">
                        <div className="flex items-center justify-between">
                          <h3 className="font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
                            📊 The Day in Numbers
                          </h3>
                          <span className="font-mono text-xs font-semibold text-emerald-300">
                            Avg {daily.highlights.group_avg.toFixed(0)}
                          </span>
                        </div>

                        {daily.roundAverages && (
                          <div className="mt-3 grid grid-cols-5 gap-1.5">
                            {daily.roundAverages.map((avg, idx) => {
                              const isHardest = idx + 1 === daily.highlights?.hardest_round;
                              return (
                                <div
                                  key={idx}
                                  className={`rounded-lg border px-1.5 py-1.5 text-center ${
                                    isHardest
                                      ? "border-rose-400/45 bg-rose-950/45"
                                      : "border-[#d8aa5b]/20 bg-black/25"
                                  }`}
                                >
                                  <div className="text-[10px] font-semibold text-[#baa98c]">
                                    R{idx + 1}
                                  </div>
                                  <div
                                    className={`font-mono text-xs font-bold tabular-nums ${
                                      isHardest ? "text-rose-200" : "text-[#f4ead5]"
                                    }`}
                                  >
                                    {avg.toFixed(0)}
                                  </div>
                                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                                    <div
                                      className={`h-full rounded-full ${
                                        isHardest ? "bg-rose-400" : "bg-[#d8aa5b]"
                                      }`}
                                      style={{ width: `${Math.min(100, Math.max(4, avg))}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="mt-3 space-y-2 text-xs">
                          <div className="flex items-start gap-2 rounded-xl border border-[#d8aa5b]/15 bg-black/20 px-3 py-2">
                            <span>⛰️</span>
                            <div>
                              <span className="font-semibold text-[#f4ead5]">Hardest round:</span>{" "}
                              <span className="text-[#d9cdb7]">
                                R{daily.highlights.hardest_round} (avg{" "}
                                {daily.highlights.hardest_round_avg.toFixed(0)})
                              </span>
                            </div>
                          </div>

                          {daily.highlights.shot && (
                            <button
                              type="button"
                              onClick={() =>
                                daily.highlights?.shot?.discord_id &&
                                selectPlayer(daily.highlights.shot.discord_id)
                              }
                              className="flex w-full items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-950/35 px-3 py-2 text-left transition hover:bg-emerald-950/50"
                            >
                              <span>🔭</span>
                              <div>
                                <span className="font-semibold text-emerald-200">
                                  Shot of the day:
                                </span>{" "}
                                <span className="font-semibold text-[#f4ead5]">
                                  {daily.highlights.shot.username}
                                </span>{" "}
                                <span className="text-[#d9cdb7]">
                                  — {daily.highlights.shot.score} on R{daily.highlights.shot.round}{" "}
                                  (avg {daily.highlights.shot.group_avg.toFixed(0)}, +
                                  {daily.highlights.shot.value.toFixed(0)} pts)
                                </span>
                              </div>
                            </button>
                          )}

                          {daily.highlights.whiff && (
                            <button
                              type="button"
                              onClick={() =>
                                daily.highlights?.whiff?.discord_id &&
                                selectPlayer(daily.highlights.whiff.discord_id)
                              }
                              className="kraken-panel relative flex w-full items-start gap-2 overflow-hidden rounded-xl border px-3 py-2.5 pr-16 text-left transition hover:brightness-110"
                            >
                              <KrakenTentacles className="absolute -right-1 -bottom-1" />
                              <span>🦑</span>
                              <div className="relative z-10">
                                <span className="font-semibold text-rose-200">
                                  Whiff of the day:
                                </span>{" "}
                                <span className="font-semibold text-[#f4ead5]">
                                  {daily.highlights.whiff.username}
                                </span>{" "}
                                <span className="text-rose-100/85">
                                  — {daily.highlights.whiff.score} on R
                                  {daily.highlights.whiff.round} (−{daily.highlights.whiff.cost} pts)
                                </span>
                              </div>
                            </button>
                          )}
                        </div>
                      </div>
                    </CartoucheCard>
                  )}

                  <SailingShipDivider label="Soundings" />

                  <div>
                    <div className="mb-2 flex items-center justify-between px-1">
                      <h3 className="font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
                        ⚓ Leaderboard ({daily.scores.length})
                      </h3>
                      <span className="text-[11px] text-[#baa98c]">Tap player for stats</span>
                    </div>
                    <CartoucheCard scaleBar>
                      <div className="divide-y divide-[#d8aa5b]/12">
                        {daily.scores.map((row) => (
                          <button
                            key={row.discordId}
                            type="button"
                            onClick={() => selectPlayer(row.discordId)}
                            className="flex w-full flex-col gap-2 px-3.5 py-3 text-left transition hover:bg-[#d8aa5b]/[0.06] active:bg-[#d8aa5b]/[0.1]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <WaxSealRank rank={row.rank} size="sm" />
                                <TeamBadge team={row.team} compact />
                                <span className="truncate text-sm font-semibold text-[#f4ead5]">
                                  {row.username}<SexiestMarker active={meta.sexiestDiscordId === row.discordId} />
                                </span>
                              </div>
                              <span className="font-mono text-base font-bold text-[#f2d28b] tabular-nums">
                                {row.finalScore}
                              </span>
                            </div>
                            <div className="pl-8">
                              <RoundPills rounds={row.rounds} roundEmojis={row.roundEmojis} />
                            </div>
                          </button>
                        ))}
                      </div>
                    </CartoucheCard>
                  </div>
                </>
              )}
            </motion.div>
          )}

          {board === "weekly" && weekly && (
            <motion.div
              key={`weekly-${weekly.period}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <PeriodStepper
                title={`Week ${weekly.isoWeek} Recap (${fmtMonthDay(weekly.startDate)} – ${fmtMonthDay(weekly.endDate)})`}
                subtitle={`Drop-${weekly.drops} Average · ${weekly.standings.length} players`}
                compassHeading={compassHeading}
                canPrev={canPrevWeek}
                canNext={canNextWeek}
                showLatest={weekly.period !== meta.currentWeek.period}
                onPrev={() => stepWeek(-1)}
                onNext={() => stepWeek(1)}
                onLatest={() => onNavigate("/weekly")}
              />

              {weekly.standings.length === 0 ? (
                <CartoucheCard className="mt-4 p-7 text-center text-sm text-[#d9cdb7]">
                  No scores posted for Week {weekly.isoWeek}.
                </CartoucheCard>
              ) : (
                <>
                  <PodiumSpotlight
                    items={weekly.standings.slice(0, 3).map((s) => ({
                      rank: s.rank,
                      discordId: s.discordId,
                      username: s.username,
                      team: s.team,
                      value: s.weeklyAvg,
                      decimals: 1,
                      sublabel: `${s.bestScore} best · ${s.gamesPlayed}/7`,
                    }))}
                    onSelectPlayer={selectPlayer}
                    sexiestDiscordId={meta.sexiestDiscordId}
                  />

                  <div className="mt-3 space-y-2.5">
                    {weekly.bungus && (
                      <button
                        type="button"
                        onClick={() => selectPlayer(weekly.bungus!.discord_id)}
                        className="block w-full text-left"
                      >
                        <CartoucheCard variant="kraken" className="px-4 py-3 pr-16">
                          <KrakenTentacles className="absolute -right-1 -bottom-1" />
                          <div className="relative z-10 flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-amber-300">
                                💩 Bungus Jones
                              </div>
                              <div className="mt-0.5 text-sm font-semibold text-[#f4ead5]">
                                {weekly.bungus.username}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-mono text-base font-bold text-amber-200">
                                {weekly.bungus.worst_score}
                              </div>
                              <div className="text-[11px] text-rose-200/75">
                                {fmtShortDayDate(weekly.bungus.game_date)}
                              </div>
                            </div>
                          </div>
                        </CartoucheCard>
                      </button>
                    )}

                    {weekly.lostBud && (
                      <button
                        type="button"
                        onClick={() => selectPlayer(weekly.lostBud!.discordId)}
                        className="block w-full text-left"
                      >
                        <CartoucheCard variant="kraken" className="px-4 py-3 pr-16">
                          <KrakenTentacles className="absolute -right-1 -bottom-1" />
                          <div className="relative z-10 flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-rose-300">
                                🗺️ I Think Yer Fuckin&apos; Lost Bud
                              </div>
                              <div className="mt-0.5 text-sm font-semibold text-[#f4ead5]">
                                {weekly.lostBud.username}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-mono text-base font-bold text-rose-200">
                                {weekly.lostBud.score} on R{weekly.lostBud.round}
                              </div>
                              <div className="text-[11px] text-rose-200/75">
                                {fmtShortDayDate(weekly.lostBud.gameDate)}
                              </div>
                            </div>
                          </div>
                        </CartoucheCard>
                      </button>
                    )}
                  </div>

                  {weekly.highlights && (
                    <CartoucheCard scaleBar className="mt-4">
                      <div className="p-4 text-xs">
                        <h3 className="font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
                          📊 The Week in Numbers
                        </h3>
                        <div className="mt-2.5 space-y-2 text-[#d9cdb7]">
                          <div className="flex justify-between rounded-xl border border-[#d8aa5b]/15 bg-black/20 px-3 py-2">
                            <span>Group avg ({weekly.highlights.total_games} games)</span>
                            <span className="font-mono font-bold text-[#f4ead5]">
                              {weekly.highlights.group_avg.toFixed(0)}
                            </span>
                          </div>
                          <div className="flex justify-between rounded-xl border border-[#d8aa5b]/15 bg-black/20 px-3 py-2">
                            <span>⛰️ Hardest day</span>
                            <span className="font-mono text-[#f4ead5]">
                              {fmtShortDayDate(weekly.highlights.hardest_day.game_date)} (
                              {weekly.highlights.hardest_day.avg.toFixed(0)})
                            </span>
                          </div>
                          <div className="flex justify-between rounded-xl border border-[#d8aa5b]/15 bg-black/20 px-3 py-2">
                            <span>⚡ High game</span>
                            <span className="font-semibold text-[#f2d28b]">
                              {weekly.highlights.high_game.username} ·{" "}
                              {weekly.highlights.high_game.score} (
                              {fmtShortDay(weekly.highlights.high_game.game_date)})
                            </span>
                          </div>
                          {weekly.highlights.shot && (
                            <div className="rounded-xl border border-emerald-400/25 bg-emerald-950/35 px-3 py-2">
                              🔭 <strong className="text-emerald-200">Shot:</strong>{" "}
                              {weekly.highlights.shot.username} — {weekly.highlights.shot.score} on
                              R{weekly.highlights.shot.round} (+
                              {weekly.highlights.shot.value.toFixed(0)},{" "}
                              {fmtMonthDay(weekly.highlights.shot.game_date)})
                            </div>
                          )}
                          {weekly.highlights.whiff && (
                            <div className="kraken-panel relative overflow-hidden rounded-xl border px-3 py-2 pr-14">
                              <KrakenTentacles className="absolute -right-1 -bottom-2" />
                              <div className="relative z-10">
                                🦑 <strong className="text-rose-200">Whiff:</strong>{" "}
                                {weekly.highlights.whiff.username} —{" "}
                                {weekly.highlights.whiff.score} on R
                                {weekly.highlights.whiff.round} (−
                                {weekly.highlights.whiff.cost} pts,{" "}
                                {fmtMonthDay(weekly.highlights.whiff.game_date)})
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </CartoucheCard>
                  )}

                  <SailingShipDivider label="Voyage Log" />

                  <div>
                    <div className="mb-2 flex items-center justify-between px-1">
                      <h3 className="font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
                        ⚓ Standings (Drop-2 Average)
                      </h3>
                      <span className="text-[11px] text-[#baa98c]">
                        Tap row for 7-day breakdown
                      </span>
                    </div>
                    <CartoucheCard scaleBar>
                      <div className="divide-y divide-[#d8aa5b]/12">
                        {weekly.standings.map((row) => {
                          const isOpen = expandedWeeklyId === row.discordId;
                          return (
                            <div key={row.discordId}>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedWeeklyId(isOpen ? null : row.discordId)
                                }
                                className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left transition hover:bg-[#d8aa5b]/[0.06]"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <WaxSealRank rank={row.rank} size="sm" />
                                  <TeamBadge team={row.team} compact />
                                  <div className="min-w-0">
                                    <div className="truncate text-sm font-semibold text-[#f4ead5]">
                                      {row.username}<SexiestMarker active={meta.sexiestDiscordId === row.discordId} />
                                    </div>
                                    <div className="text-[11px] text-[#baa98c]">
                                      {row.bestScore} best · {row.gamesPlayed}/7 days
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className="text-right">
                                    <div className="font-mono text-base font-bold text-[#f2d28b] tabular-nums">
                                      {row.weeklyAvg.toFixed(1)}
                                    </div>
                                    <div className="font-mono text-[10px] text-[#baa98c] tabular-nums">
                                      {row.weeklyScore.toLocaleString("en-US")} total
                                    </div>
                                  </div>
                                  <ChevronDown
                                    className={`h-4 w-4 text-[#d8aa5b] transition-transform ${
                                      isOpen ? "rotate-180" : ""
                                    }`}
                                  />
                                </div>
                              </button>

                              {isOpen && (
                                <div className="border-t border-[#d8aa5b]/15 bg-black/30 px-3.5 py-3">
                                  <div className="grid grid-cols-7 gap-1">
                                    {row.days.map((d) => (
                                      <div
                                        key={d.gameDate}
                                        className={`rounded-lg border px-1 py-1.5 text-center ${
                                          d.dropped
                                            ? "border-rose-400/25 bg-rose-950/35 opacity-70"
                                            : "border-[#d8aa5b]/30 bg-[#2a2015]/70"
                                        }`}
                                      >
                                        <div className="text-[9px] font-semibold text-[#baa98c]">
                                          {fmtShortDay(d.gameDate)}
                                        </div>
                                        <div
                                          className={`mt-0.5 font-mono text-[11px] font-bold tabular-nums ${
                                            d.dropped
                                              ? "line-through text-rose-200"
                                              : "text-[#f4ead5]"
                                          }`}
                                        >
                                          {d.score ?? "—"}
                                        </div>
                                        {d.dropped && (
                                          <div className="mt-0.5 text-[8px] font-bold text-rose-300 uppercase">
                                            drop
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => selectPlayer(row.discordId)}
                                    className="mt-2.5 text-xs font-semibold text-[#f2d28b] underline decoration-[#d8aa5b]/45 underline-offset-4"
                                  >
                                    Open {row.username}&apos;s full profile →
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </CartoucheCard>
                  </div>
                </>
              )}
            </motion.div>
          )}

          {board === "monthly" && monthly && (
            <motion.div
              key={`monthly-${monthly.period}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <PeriodStepper
                title={fmtMonthYear(monthly.year, monthly.month)}
                subtitle={`Drop-${monthly.drops} Average · ${monthly.standings.length} players`}
                compassHeading={compassHeading}
                canPrev={canPrevMonth}
                canNext={canNextMonth}
                showLatest={monthly.period !== meta.currentMonth.period}
                onPrev={() => stepMonth(-1)}
                onNext={() => stepMonth(1)}
                onLatest={() => onNavigate("/monthly")}
              />

              {monthly.standings.length === 0 ? (
                <CartoucheCard className="mt-4 p-7 text-center text-sm text-[#d9cdb7]">
                  No scores posted for {fmtMonthYear(monthly.year, monthly.month)}.
                </CartoucheCard>
              ) : (
                <>
                  <PodiumSpotlight
                    items={monthly.standings.slice(0, 3).map((s) => ({
                      rank: s.rank,
                      discordId: s.discordId,
                      username: s.username,
                      team: null,
                      value: s.monthlyAvg,
                      decimals: 1,
                      sublabel: `${s.bestScore} best · ${s.gamesPlayed}/${monthly.daysInMonth}d`,
                    }))}
                    onSelectPlayer={selectPlayer}
                    sexiestDiscordId={meta.sexiestDiscordId}
                  />

                  {(monthly.awards.mostImproved ||
                    monthly.awards.getALife.length > 0 ||
                    monthly.awards.mia.length > 0) && (
                    <CartoucheCard scaleBar className="mt-4">
                      <div className="space-y-2 p-4 text-xs">
                        <h3 className="font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
                          🏅 Monthly Honors
                        </h3>
                        {monthly.awards.mostImproved && (
                          <div className="rounded-xl border border-emerald-400/25 bg-emerald-950/35 px-3 py-2 text-emerald-100">
                            📈 <strong>Most Improved:</strong>{" "}
                            {monthly.awards.mostImproved.username} (
                            {monthly.awards.mostImproved.prevAvg.toFixed(1)} →{" "}
                            {monthly.awards.mostImproved.currAvg.toFixed(1)}, +
                            {monthly.awards.mostImproved.improvement.toFixed(1)})
                          </div>
                        )}
                        {monthly.awards.getALife.length > 0 && (
                          <div className="rounded-xl border border-[#d8aa5b]/30 bg-[#d8aa5b]/15 px-3 py-2 text-[#fae5ad]">
                            🤪 <strong>Get a Life:</strong>{" "}
                            {monthly.awards.getALife.map((p) => p.username).join(", ")} (every day!)
                          </div>
                        )}
                        {monthly.awards.mia.length > 0 && (
                          <div className="rounded-xl border border-[#d8aa5b]/15 bg-black/20 px-3 py-2 text-[#d9cdb7]">
                            🫧 <strong>MIA:</strong>{" "}
                            {monthly.awards.mia
                              .map((p) => `${p.username} (${p.gamesPlayed} games)`)
                              .join(", ")}
                          </div>
                        )}
                      </div>
                    </CartoucheCard>
                  )}

                  {monthly.highlights && (
                    <CartoucheCard scaleBar className="mt-4">
                      <div className="p-4 text-xs">
                        <h3 className="font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
                          📊 The Month in Numbers
                        </h3>
                        <div className="mt-2.5 space-y-2 text-[#d9cdb7]">
                          <div className="flex justify-between rounded-xl border border-[#d8aa5b]/15 bg-black/20 px-3 py-2">
                            <span>Group avg ({monthly.highlights.total_games} games)</span>
                            <span className="font-mono font-bold text-[#f4ead5]">
                              {monthly.highlights.group_avg.toFixed(0)}
                            </span>
                          </div>
                          <div className="flex justify-between rounded-xl border border-[#d8aa5b]/15 bg-black/20 px-3 py-2">
                            <span>⚡ High game</span>
                            <span className="font-semibold text-[#f2d28b]">
                              {monthly.highlights.high_game.username} ·{" "}
                              {monthly.highlights.high_game.score} (
                              {fmtMonthDay(monthly.highlights.high_game.game_date)})
                            </span>
                          </div>
                          {monthly.highlights.shot && (
                            <div className="rounded-xl border border-emerald-400/25 bg-emerald-950/35 px-3 py-2">
                              🔭 <strong className="text-emerald-200">Shot:</strong>{" "}
                              {monthly.highlights.shot.username} — {monthly.highlights.shot.score}{" "}
                              on R{monthly.highlights.shot.round} (+
                              {monthly.highlights.shot.value.toFixed(0)})
                            </div>
                          )}
                          {monthly.highlights.whiff && (
                            <div className="kraken-panel relative overflow-hidden rounded-xl border px-3 py-2 pr-14">
                              <KrakenTentacles className="absolute -right-1 -bottom-2" />
                              <div className="relative z-10">
                                🦑 <strong className="text-rose-200">Whiff:</strong>{" "}
                                {monthly.highlights.whiff.username} —{" "}
                                {monthly.highlights.whiff.score} on R
                                {monthly.highlights.whiff.round} (−
                                {monthly.highlights.whiff.cost} pts)
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </CartoucheCard>
                  )}

                  <SailingShipDivider label="Monthly Log" />

                  <CartoucheCard scaleBar>
                    <div className="divide-y divide-[#d8aa5b]/12">
                      {monthly.standings.map((row) => (
                        <button
                          key={row.discordId}
                          type="button"
                          onClick={() => selectPlayer(row.discordId)}
                          className="flex w-full items-center justify-between px-3.5 py-3 text-left transition hover:bg-[#d8aa5b]/[0.06]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <WaxSealRank rank={row.rank} size="sm" />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-[#f4ead5]">
                                {row.username}<SexiestMarker active={meta.sexiestDiscordId === row.discordId} />
                              </div>
                              <div className="text-[11px] text-[#baa98c]">
                                {row.bestScore} best · {row.gamesPlayed}/{monthly.daysInMonth} days
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono text-base font-bold text-[#f2d28b] tabular-nums">
                              {row.monthlyAvg.toFixed(1)}
                            </div>
                            <div className="font-mono text-[10px] text-[#baa98c] tabular-nums">
                              {row.monthlyScore.toLocaleString("en-US")} total
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </CartoucheCard>
                </>
              )}
            </motion.div>
          )}

          {board === "alltime" && allTime && (
            <motion.div
              key="alltime"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <div className="vellum-panel mt-3 flex rounded-2xl border p-1">
                <button
                  type="button"
                  onClick={() => setAllTimeMode("best")}
                  className={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
                    allTimeMode === "best"
                      ? "border border-[#f2d28b]/50 bg-[#d8aa5b]/20 text-[#fae5ad]"
                      : "text-[#baa98c]"
                  }`}
                >
                  🏆 All-Time Best ({allTime.standings.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAllTimeMode("shame")}
                  className={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
                    allTimeMode === "shame"
                      ? "border border-rose-400/45 bg-rose-950/60 text-rose-200"
                      : "text-[#baa98c]"
                  }`}
                >
                  🦑 Shame Board ({allTime.shameBoard.length})
                </button>
              </div>

              {allTimeMode === "best" ? (
                <>
                  <PodiumSpotlight
                    items={allTime.standings.slice(0, 3).map((s) => ({
                      rank: s.rank,
                      discordId: s.discordId,
                      username: s.username,
                      team: null,
                      value: s.bestScore,
                      sublabel: `${s.avgScore.toFixed(0)} avg · ${s.gamesPlayed}g`,
                    }))}
                    onSelectPlayer={selectPlayer}
                    sexiestDiscordId={meta.sexiestDiscordId}
                  />
                  <SailingShipDivider label="Hall of Records" />
                  <CartoucheCard scaleBar>
                    <div className="divide-y divide-[#d8aa5b]/12">
                      {allTime.standings.map((row) => (
                        <button
                          key={row.discordId}
                          type="button"
                          onClick={() => selectPlayer(row.discordId)}
                          className="flex w-full items-center justify-between px-3.5 py-3 text-left transition hover:bg-[#d8aa5b]/[0.06]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <WaxSealRank rank={row.rank} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-[#f4ead5]">
                                  {row.username}<SexiestMarker active={meta.sexiestDiscordId === row.discordId} />
                                </span>
                                {row.isSeededOnly && (
                                  <span className="rounded border border-[#d8aa5b]/30 bg-[#d8aa5b]/15 px-1.5 py-0.5 text-[9px] text-[#f2d28b]">
                                    Legacy
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#baa98c]">
                                {row.avgScore.toFixed(0)} avg · {row.gamesPlayed} games ·{" "}
                                {row.totalScore.toLocaleString("en-US")} pts
                              </div>
                            </div>
                          </div>
                          <div className="font-mono text-base font-bold text-[#f7d88a] tabular-nums">
                            {row.bestScore}
                          </div>
                        </button>
                      ))}
                    </div>
                  </CartoucheCard>
                </>
              ) : (
                <div className="mt-4">
                  <div className="mb-2 flex items-center gap-1.5 px-1 text-xs text-rose-300">
                    <ShieldAlert className="h-4 w-4" />
                    <span>Personal lowest single scores in recorded history</span>
                  </div>
                  <CartoucheCard variant="kraken" scaleBar>
                    <KrakenTentacles variant="banner" />
                    <div className="divide-y divide-rose-400/15">
                      {allTime.shameBoard.map((row) => (
                        <button
                          key={row.discordId}
                          type="button"
                          onClick={() => selectPlayer(row.discordId)}
                          className="flex w-full items-center justify-between px-3.5 py-3 text-left transition hover:bg-rose-500/10"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="w-6 text-center text-sm">
                              {row.rank <= 3 ? "🦑" : `${row.rank}.`}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-[#f4ead5]">
                                {row.username}<SexiestMarker active={meta.sexiestDiscordId === row.discordId} />
                              </div>
                              <div className="text-[11px] text-rose-200/70">
                                {row.avgScore.toFixed(0)} avg · {row.gamesPlayed} games
                              </div>
                            </div>
                          </div>
                          <div className="font-mono text-base font-bold text-rose-300 tabular-nums">
                            {row.worstScore}
                          </div>
                        </button>
                      ))}
                    </div>
                  </CartoucheCard>
                </div>
              )}
            </motion.div>
          )}

          {board === "handicap" && handicap && (
            <motion.div
              key={`handicap-${handicap.gameDate}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <PeriodStepper
                title={`♿ Handicap — ${fmtShortDayDate(handicap.gameDate)}`}
                subtitle={
                  handicap.groupAvg !== null
                    ? `Qualifying group 30d avg ${handicap.groupAvg.toFixed(1)} · ${handicap.entries.length} players`
                    : `Requires ${handicap.minGames}+ games (${handicap.windowDays}-day window)`
                }
                compassHeading={compassHeading}
                canPrev={canPrevDate}
                canNext={canNextDate}
                showLatest={handicap.gameDate !== meta.latestDate}
                onPrev={() => stepDate(-1)}
                onNext={() => stepDate(1)}
                onLatest={() => onNavigate("/handicap")}
              />

              <CartoucheCard className="mt-3 px-3.5 py-2.5 text-[11px] text-[#d9cdb7]">
                <Compass className="mr-1.5 inline h-3.5 w-3.5 text-[#f2d28b]" />
                Adjusted = raw score + (group 30d avg − your 30d avg). Only today&apos;s qualifying
                players set the group average.
              </CartoucheCard>

              {handicap.entries.length === 0 ? (
                <CartoucheCard className="mt-4 p-7 text-center text-sm text-[#d9cdb7]">
                  No qualifying handicap scores for {fmtShortDayDate(handicap.gameDate)}.
                </CartoucheCard>
              ) : (
                <>
                  <PodiumSpotlight
                    items={handicap.entries.slice(0, 3).map((e) => ({
                      rank: e.rank,
                      discordId: e.discordId,
                      username: e.username,
                      team: e.team,
                      value: e.adjusted,
                      sublabel: `raw ${e.raw} (${e.handicapDelta >= 0 ? "+" : ""}${e.handicapDelta.toFixed(0)})`,
                    }))}
                    onSelectPlayer={selectPlayer}
                    sexiestDiscordId={meta.sexiestDiscordId}
                  />

                  <SailingShipDivider label="Calibrated" />

                  <CartoucheCard scaleBar>
                    <div className="divide-y divide-[#d8aa5b]/12">
                      {handicap.entries.map((entry) => {
                        const deltaStr = `${entry.handicapDelta >= 0 ? "+" : ""}${entry.handicapDelta.toFixed(0)}`;
                        return (
                          <button
                            key={entry.discordId}
                            type="button"
                            onClick={() => selectPlayer(entry.discordId)}
                            className="flex w-full flex-col gap-2 px-3.5 py-3 text-left transition hover:bg-[#d8aa5b]/[0.06]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <WaxSealRank rank={entry.rank} size="sm" />
                                <TeamBadge team={entry.team} compact />
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-semibold text-[#f4ead5]">
                                    {entry.username}<SexiestMarker active={meta.sexiestDiscordId === entry.discordId} />
                                  </div>
                                  <div className="text-[11px] text-[#baa98c]">
                                    Raw {entry.raw} · 30d avg {entry.personalAvg.toFixed(1)} ·{" "}
                                    <span
                                      className={
                                        entry.handicapDelta >= 0
                                          ? "text-emerald-300"
                                          : "text-amber-300"
                                      }
                                    >
                                      {deltaStr} hcp
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <span className="font-mono text-base font-bold text-[#f2d28b] tabular-nums">
                                {entry.adjusted.toFixed(0)}
                              </span>
                            </div>
                            <div className="pl-8">
                              <RoundPills rounds={entry.rounds} roundEmojis={entry.roundEmojis} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </CartoucheCard>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
