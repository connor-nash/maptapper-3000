import { TeamKey } from "../types";

export function TeamBadge({ team, compact = false }: { team: TeamKey | null; compact?: boolean }) {
  if (!team) return null;
  if (team === "magma") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-red-400/35 bg-red-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-orange-200"
        title="Team Magma"
      >
        <span>🌋</span>
        {!compact && <span>Magma</span>}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-sky-200"
      title="Team Ocean"
    >
      <span>🌊</span>
      {!compact && <span>Ocean</span>}
    </span>
  );
}

export function SexiestMarker({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <span title="Sexiest Player Alive" aria-label="Sexiest Player Alive">
      {" "}
      😏
    </span>
  );
}

function pillTone(score: number): string {
  if (score === 100) return "border-[#f2d28b]/55 bg-[#d8aa5b]/20 text-[#fae5ad]";
  if (score >= 90) return "border-emerald-400/35 bg-emerald-500/12 text-emerald-100";
  if (score >= 70) return "border-[#d8aa5b]/24 bg-[#2a2015]/70 text-[#f4ead5]";
  return "border-rose-400/35 bg-rose-950/50 text-rose-200";
}

export function RoundPills({
  rounds,
  roundEmojis,
  compact = false,
}: {
  rounds: number[];
  roundEmojis?: (string | null)[] | null;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {rounds.map((score, i) => {
        const emoji = roundEmojis?.[i] ?? null;
        return (
          <span
            key={i}
            className={`inline-flex items-center gap-0.5 rounded-md border font-mono tabular-nums ${pillTone(score)} ${
              compact ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs"
            }`}
          >
            <span>{score}</span>
            {emoji && <span className="leading-none">{emoji}</span>}
          </span>
        );
      })}
    </div>
  );
}
