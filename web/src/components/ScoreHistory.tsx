import { useEffect, useMemo, useRef, useState } from "react";
import { PlayerProfileGame } from "../types";
import { addIsoDays, fmtShortDayDate } from "../utils/format";
import { CartoucheCard } from "./NauticalArt";

export interface ThermalBand {
  key: string;
  bandLabel: string;
  fill: string;
  border: string;
  glow?: string;
  textColor: string;
}

const MISSED_BAND: ThermalBand = {
  key: "missed",
  bandLabel: "Missed",
  fill: "rgba(26, 20, 12, 0.88)",
  border: "rgba(216, 170, 91, 0.18)",
  textColor: "#8f7e63",
};

// Ordered Cool -> Hot so legends can iterate directly.
export const THERMAL_BANDS: readonly ThermalBand[] = [
  {
    key: "lt500",
    bandLabel: "< 500",
    fill: "#3730a3",
    border: "rgba(129, 140, 248, 0.44)",
    textColor: "#c7d2fe",
  },
  {
    key: "500",
    bandLabel: "500–549",
    fill: "#6366f1",
    border: "rgba(165, 180, 252, 0.46)",
    textColor: "#e0e7ff",
  },
  {
    key: "550",
    bandLabel: "550–599",
    fill: "#3b82f6",
    border: "rgba(147, 197, 253, 0.46)",
    textColor: "#dbeafe",
  },
  {
    key: "600",
    bandLabel: "600–649",
    fill: "#06b6d4",
    border: "rgba(103, 232, 249, 0.46)",
    textColor: "#cffafe",
  },
  {
    key: "650",
    bandLabel: "650–699",
    fill: "#14b8a6",
    border: "rgba(94, 234, 212, 0.46)",
    textColor: "#ccfbf1",
  },
  {
    key: "700",
    bandLabel: "700–749",
    fill: "#22c55e",
    border: "rgba(134, 239, 172, 0.46)",
    textColor: "#dcfce7",
  },
  {
    key: "750",
    bandLabel: "750–799",
    fill: "#84cc16",
    border: "rgba(190, 242, 100, 0.46)",
    textColor: "#ecfccb",
  },
  {
    key: "800",
    bandLabel: "800–849",
    fill: "#eab308",
    border: "rgba(253, 224, 71, 0.48)",
    textColor: "#fef9c3",
  },
  {
    key: "850",
    bandLabel: "850–899",
    fill: "#f59e0b",
    border: "rgba(252, 211, 77, 0.52)",
    textColor: "#fef3c7",
  },
  {
    key: "900",
    bandLabel: "900–949",
    fill: "#f97316",
    border: "rgba(253, 186, 116, 0.58)",
    textColor: "#ffedd5",
  },
  {
    key: "950",
    bandLabel: "950–1000",
    fill: "#ff4d2a",
    border: "rgba(255, 186, 148, 0.72)",
    glow: "0 0 8px rgba(255, 77, 42, 0.42)",
    textColor: "#ffe4dc",
  },
];

export function getScoreThermalBand(score: number | null): ThermalBand {
  if (score === null) return MISSED_BAND;
  if (score >= 950) return THERMAL_BANDS[10];
  if (score >= 900) return THERMAL_BANDS[9];
  if (score >= 850) return THERMAL_BANDS[8];
  if (score >= 800) return THERMAL_BANDS[7];
  if (score >= 750) return THERMAL_BANDS[6];
  if (score >= 700) return THERMAL_BANDS[5];
  if (score >= 650) return THERMAL_BANDS[4];
  if (score >= 600) return THERMAL_BANDS[3];
  if (score >= 550) return THERMAL_BANDS[2];
  if (score >= 500) return THERMAL_BANDS[1];
  return THERMAL_BANDS[0];
}

export function MiniHeatmapStrip({
  days,
  size = "sm",
  className = "",
}: {
  days: { gameDate: string; finalScore: number | null }[];
  size?: "sm" | "md";
  className?: string;
}) {
  const cellSize = size === "md" ? "h-3.5 w-3.5 rounded-[3px]" : "h-2.5 w-2.5 rounded-[2px]";
  return (
    <div className={`inline-flex items-center gap-1 ${className}`}>
      {days.map((d) => {
        const band = getScoreThermalBand(d.finalScore);
        return (
          <span
            key={d.gameDate}
            title={`${fmtShortDayDate(d.gameDate)}: ${d.finalScore ?? "Missed"}`}
            className={`inline-block border ${cellSize}`}
            style={{
              backgroundColor: band.fill,
              borderColor: band.border,
              boxShadow: band.glow,
            }}
          />
        );
      })}
    </div>
  );
}

const WEEKDAY_ROWS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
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
const HEATMAP_WEEKS = 16;
const Y_AXIS_TICKS = [1000, 900, 800, 700, 600, 500] as const;

type ChartMode = "heatmap" | "bars";
type BarRange = "14d" | "30d" | "all";

function weekdayOffsetMon(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return (utcDay + 6) % 7;
}

function fmtTooltipDate(dateStr: string, todayYear: string): string {
  const base = fmtShortDayDate(dateStr);
  const year = dateStr.slice(0, 4);
  return year !== todayYear ? `${base}, ${year}` : base;
}

function fmtAxisDate(dateStr: string): string {
  return `${Number(dateStr.slice(5, 7))}/${Number(dateStr.slice(8, 10))}`;
}

export function ScoreHistoryCard({
  games,
  today,
  currentWeekPeriod,
  className = "",
}: {
  games: PlayerProfileGame[];
  today: string;
  currentWeekPeriod: string;
  className?: string;
}) {
  const [mode, setMode] = useState<ChartMode>("heatmap");
  const [barRange, setBarRange] = useState<BarRange>("14d");

  const gamesByDate = useMemo(() => {
    const map = new Map<string, PlayerProfileGame>();
    for (const g of games) {
      map.set(g.gameDate, g);
    }
    return map;
  }, [games]);

  const earliestDate = useMemo(() => {
    if (games.length === 0) return today;
    return games[games.length - 1].gameDate;
  }, [games, today]);

  const defaultSelectedDate = games[0]?.gameDate ?? today;
  const [selectedDate, setSelectedDate] = useState<string>(defaultSelectedDate);

  useEffect(() => {
    setSelectedDate(games[0]?.gameDate ?? today);
  }, [games, today]);

  const heatmapScrollRef = useRef<HTMLDivElement | null>(null);
  const barScrollRef = useRef<HTMLDivElement | null>(null);

  const heatmapWeeks = useMemo(() => {
    const todayMon = addIsoDays(today, -weekdayOffsetMon(today));
    const startMon = addIsoDays(todayMon, -(HEATMAP_WEEKS - 1) * 7);
    const cols: { weekStart: string; monthLabel: string | null; dates: string[] }[] = [];
    let prevMonthKey = "";
    for (let w = 0; w < HEATMAP_WEEKS; w++) {
      const weekStart = addIsoDays(startMon, w * 7);
      const dates = Array.from({ length: 7 }, (_, i) => addIsoDays(weekStart, i));
      const labelSource = dates.find((d) => d.slice(8, 10) === "01") ?? weekStart;
      const monthKey = labelSource.slice(0, 7);
      const monthNum = Number(labelSource.slice(5, 7));
      const showLabel =
        w === 0 || monthKey !== prevMonthKey ? MONTHS_SHORT[monthNum] : null;
      prevMonthKey = monthKey;
      cols.push({ weekStart, monthLabel: showLabel, dates });
    }
    return cols;
  }, [today]);

  const barDates = useMemo(() => {
    let startDate: string;
    if (barRange === "14d") {
      startDate = addIsoDays(today, -13);
    } else if (barRange === "30d") {
      startDate = addIsoDays(today, -29);
    } else {
      const minDefault = addIsoDays(today, -13);
      startDate = earliestDate < minDefault ? earliestDate : minDefault;
    }
    const list: string[] = [];
    let cur = startDate;
    while (cur <= today && list.length < 730) {
      list.push(cur);
      cur = addIsoDays(cur, 1);
    }
    return list;
  }, [barRange, earliestDate, today]);

  useEffect(() => {
    if (mode === "heatmap" && heatmapScrollRef.current) {
      heatmapScrollRef.current.scrollLeft = heatmapScrollRef.current.scrollWidth;
    }
  }, [mode, heatmapWeeks]);

  useEffect(() => {
    if (mode === "bars" && barScrollRef.current) {
      barScrollRef.current.scrollLeft = barScrollRef.current.scrollWidth;
    }
  }, [mode, barRange, barDates.length]);

  const selectedGame = gamesByDate.get(selectedDate) ?? null;
  const isUpcoming = selectedDate > today;
  const selectedBand = getScoreThermalBand(selectedGame ? selectedGame.finalScore : null);
  const todayYear = today.slice(0, 4);

  const barStep = barDates.length <= 16 ? 3 : barDates.length <= 35 ? 5 : 7;
  const needsBarScroll = barDates.length > 20;
  const barColMinWidth = barRange === "30d" ? 13 : 10;

  return (
    <CartoucheCard scaleBar className={className}>
      <div className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
            📊 Score History
          </h3>
          <div
            role="group"
            aria-label="Score history view"
            className="inline-flex rounded-xl border border-[#d8aa5b]/30 bg-[#140f09]/90 p-0.5"
          >
            <button
              type="button"
              aria-pressed={mode === "heatmap"}
              onClick={() => setMode("heatmap")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                mode === "heatmap"
                  ? "bg-[#d8aa5b]/25 text-[#fae5ad] shadow-[inset_0_1px_0_rgba(247,216,138,0.28)]"
                  : "text-[#baa98c] hover:text-[#f4ead5]"
              }`}
            >
              Heatmap
            </button>
            <button
              type="button"
              aria-pressed={mode === "bars"}
              onClick={() => setMode("bars")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                mode === "bars"
                  ? "bg-[#d8aa5b]/25 text-[#fae5ad] shadow-[inset_0_1px_0_rgba(247,216,138,0.28)]"
                  : "text-[#baa98c] hover:text-[#f4ead5]"
              }`}
            >
              Bars
            </button>
          </div>
        </div>

        {mode === "bars" && (
          <div className="mt-2.5 flex items-center justify-end gap-1">
            {(
              [
                { key: "14d", label: "14d" },
                { key: "30d", label: "30d" },
                { key: "all", label: "All" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={barRange === opt.key}
                onClick={() => setBarRange(opt.key)}
                className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  barRange === opt.key
                    ? "border-[#f2d28b]/55 bg-[#d8aa5b]/20 text-[#fae5ad]"
                    : "border-[#d8aa5b]/20 bg-black/25 text-[#baa98c] hover:text-[#f4ead5]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Fixed readout banner prevents tooltip clipping inside horizontal mobile scrollers. */}
        <div
          aria-live="polite"
          className="mt-3 rounded-xl border border-[#d8aa5b]/25 bg-black/30 px-3 py-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-3 w-3 shrink-0 rounded-[3px] border"
                style={{
                  backgroundColor: isUpcoming ? "transparent" : selectedBand.fill,
                  borderColor: isUpcoming ? "rgba(216,170,91,0.3)" : selectedBand.border,
                  boxShadow: isUpcoming ? undefined : selectedBand.glow,
                }}
              />
              <span className="truncate text-xs font-semibold text-[#f4ead5]">
                {fmtTooltipDate(selectedDate, todayYear)}
              </span>
            </div>
            {selectedGame ? (
              <span
                className="shrink-0 rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums"
                style={{
                  backgroundColor: "rgba(18, 14, 9, 0.72)",
                  borderColor: selectedBand.border,
                  color: selectedBand.textColor,
                }}
              >
                {selectedGame.finalScore} pts
              </span>
            ) : (
              <span className="shrink-0 text-xs font-medium text-[#9f8d70]">
                {isUpcoming ? "Upcoming" : "Missed"}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
            {selectedGame ? (
              <span
                className={
                  selectedGame.countedInWeekly ? "text-emerald-300/95" : "text-amber-300/90"
                }
              >
                {selectedGame.countedInWeekly
                  ? `✓ ${
                      selectedGame.weekPeriod === currentWeekPeriod ? "Counting" : "Counted"
                    } in Week ${selectedGame.isoWeek} Top 5`
                  : `✗ Dropped in Week ${selectedGame.isoWeek} (Drop-2)`}
              </span>
            ) : (
              <span className="text-[#8f7e63]">
                {isUpcoming ? "Puzzle not yet played" : "No submission recorded"}
              </span>
            )}
            <span className="font-mono text-[10px] text-[#8f7e63]">
              {selectedGame
                ? `${selectedBand.bandLabel} tier`
                : isUpcoming
                  ? "—"
                  : "Tap any day"}
            </span>
          </div>
        </div>

        {mode === "heatmap" ? (
          <div className="mt-3 flex items-stretch gap-1.5">
            <div className="flex shrink-0 flex-col pt-5">
              <div className="flex flex-col gap-[3px]">
                {WEEKDAY_ROWS.map((dayLabel) => (
                  <div
                    key={dayLabel}
                    className="flex h-[18px] items-center font-mono text-[9px] text-[#9f8d70] sm:h-5"
                  >
                    {dayLabel}
                  </div>
                ))}
              </div>
            </div>
            <div
              ref={heatmapScrollRef}
              className="no-scrollbar min-w-0 flex-1 overflow-x-auto pb-1"
            >
              <div className="inline-flex min-w-max gap-[3px] pr-1">
                {heatmapWeeks.map((col) => (
                  <div key={col.weekStart} className="flex flex-col">
                    <div className="mb-1 h-4 text-left font-mono text-[9px] leading-4 text-[#c7b89c]">
                      {col.monthLabel ?? ""}
                    </div>
                    <div className="flex flex-col gap-[3px]">
                      {col.dates.map((dateStr) => {
                        const game = gamesByDate.get(dateStr) ?? null;
                        const upcoming = dateStr > today;
                        const selected = dateStr === selectedDate;
                        const band = getScoreThermalBand(game ? game.finalScore : null);

                        return (
                          <button
                            key={dateStr}
                            type="button"
                            onClick={() => setSelectedDate(dateStr)}
                            onMouseEnter={() => setSelectedDate(dateStr)}
                            aria-label={`${fmtTooltipDate(dateStr, todayYear)}: ${
                              game
                                ? `${game.finalScore} points`
                                : upcoming
                                  ? "Upcoming"
                                  : "Missed"
                            }`}
                            className={`relative h-[18px] w-[18px] rounded-[4px] border transition-transform sm:h-5 sm:w-5 ${
                              upcoming
                                ? "border-dashed border-[#d8aa5b]/16 bg-transparent opacity-45"
                                : ""
                            } ${
                              selected
                                ? "z-10 scale-105 ring-2 ring-[#f7e1a0] ring-offset-1 ring-offset-[#17110a]"
                                : "hover:brightness-110"
                            }`}
                            style={
                              upcoming
                                ? undefined
                                : {
                                    backgroundColor: band.fill,
                                    borderColor: band.border,
                                    boxShadow: band.glow,
                                  }
                            }
                          >
                            {game && !game.countedInWeekly && (
                              <span
                                aria-hidden="true"
                                className="absolute right-[2px] bottom-[2px] h-1 w-1 rounded-full bg-[#120e09]/85 ring-1 ring-[#f4ead5]/55"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3">
            <div className="flex gap-1.5">
              <div className="flex h-36 shrink-0 flex-col justify-between pb-[1px] font-mono text-[9px] text-[#9f8d70] tabular-nums">
                {Y_AXIS_TICKS.map((tick) => (
                  <span key={tick} className="leading-none">
                    {tick}
                  </span>
                ))}
              </div>
              <div
                ref={barScrollRef}
                className={`${
                  needsBarScroll ? "no-scrollbar overflow-x-auto" : "overflow-x-hidden"
                } min-w-0 flex-1`}
              >
                <div
                  style={
                    needsBarScroll
                      ? { minWidth: `${barDates.length * barColMinWidth}px` }
                      : undefined
                  }
                >
                  <div className="relative h-36 border-b border-[#d8aa5b]/30">
                    {Y_AXIS_TICKS.slice(0, -1).map((tick) => {
                      const bottomPct = ((tick - 500) / 500) * 100;
                      return (
                        <div
                          key={tick}
                          aria-hidden="true"
                          className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-[#d8aa5b]/14"
                          style={{ bottom: `${bottomPct}%` }}
                        />
                      );
                    })}

                    <div className="relative z-10 flex h-full items-end gap-[3px] px-0.5">
                      {barDates.map((dateStr) => {
                        const game = gamesByDate.get(dateStr) ?? null;
                        const selected = dateStr === selectedDate;
                        const band = getScoreThermalBand(game ? game.finalScore : null);
                        const heightPct = game
                          ? game.finalScore < 500
                            ? 6
                            : Math.max(8, ((Math.min(1000, game.finalScore) - 500) / 500) * 100)
                          : 0;

                        return (
                          <button
                            key={dateStr}
                            type="button"
                            onClick={() => setSelectedDate(dateStr)}
                            onMouseEnter={() => setSelectedDate(dateStr)}
                            aria-label={`${fmtTooltipDate(dateStr, todayYear)}: ${
                              game ? `${game.finalScore} points` : "Missed"
                            }`}
                            className={`group relative flex h-full min-w-0 flex-1 items-end rounded-t-sm px-[0.5px] transition-colors ${
                              selected ? "bg-[#f2d28b]/10" : "hover:bg-[#f2d28b]/5"
                            }`}
                          >
                            {game ? (
                              <span
                                className={`block w-full rounded-t-[3px] border transition-all ${
                                  selected ? "ring-1 ring-[#f7e1a0]" : ""
                                } ${!game.countedInWeekly ? "opacity-80" : ""}`}
                                style={{
                                  height: `${heightPct}%`,
                                  backgroundColor: band.fill,
                                  borderColor: selected ? "#f7e1a0" : band.border,
                                  boxShadow: band.glow,
                                }}
                              />
                            ) : (
                              <span
                                className={`block h-[3px] w-full rounded-t-[2px] border ${
                                  selected ? "ring-1 ring-[#f7e1a0]" : ""
                                }`}
                                style={{
                                  backgroundColor: band.fill,
                                  borderColor: selected ? "#f7e1a0" : band.border,
                                }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-1.5 flex gap-[3px] px-0.5">
                    {barDates.map((dateStr, idx) => {
                      const showTick =
                        idx === barDates.length - 1 ||
                        (idx % barStep === 0 && barDates.length - 1 - idx >= 2);
                      return (
                        <div
                          key={dateStr}
                          className="min-w-0 flex-1 overflow-visible text-center font-mono text-[8.5px] whitespace-nowrap text-[#9f8d70] tabular-nums"
                        >
                          {showTick ? fmtAxisDate(dateStr) : ""}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#d8aa5b]/15 pt-2.5 text-[10px] text-[#baa98c]">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[2px] border"
              style={{
                backgroundColor: MISSED_BAND.fill,
                borderColor: MISSED_BAND.border,
              }}
            />
            <span>Missed</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#93c5fd]">Cool</span>
            <div className="flex items-center gap-[2px]">
              {THERMAL_BANDS.map((band) => (
                <span
                  key={band.key}
                  title={band.bandLabel}
                  className="inline-block h-2.5 w-2.5 rounded-[2px] border"
                  style={{
                    backgroundColor: band.fill,
                    borderColor: band.border,
                  }}
                />
              ))}
            </div>
            <span className="text-[#fca58b]">Hot</span>
          </div>
          <div className="w-full text-right font-mono text-[9px] text-[#8f7e63]">
            &lt;500 · 550 · 650 · 750 · 850 · 950+
          </div>
        </div>
      </div>
    </CartoucheCard>
  );
}
