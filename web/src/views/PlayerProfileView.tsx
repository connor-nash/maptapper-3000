import { ArrowLeft } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { apiFetch, UnauthorizedError } from "../api";
import {
  CartoucheCard,
  KrakenTentacles,
  MarinersCompassRose,
  SailingShipDivider,
} from "../components/NauticalArt";
import { RoundPills, SexiestMarker, TeamBadge } from "../components/RoundPills";
import { ScoreHistoryCard } from "../components/ScoreHistory";
import { PlayerProfileResponse } from "../types";
import { fmtShortDayDate } from "../utils/format";

const ACHIEVEMENT_NAMES: Record<string, string> = {
  perfect_score: "🎯 Perfect Score (1000)",
  turkey: "🦃 The Turkey",
  four_banger: "4️⃣ 4 Banger",
  fumble: "🏈 Fumble",
  twinsies: "👯 Twinsies",
  lost_bud: "🗺️ Lost Bud",
  most_improved: "📈 Most Improved",
  get_a_life: "🤪 Get a Life",
  mia: "🫧 MIA",
  sixty_nine: "🇰🇿 Very Nice (69)",
  team_champion: "🏆 Team Champion",
  deja_vu: "🔁 Déjà Vu",
};

function groupAchievements(
  achievements: PlayerProfileResponse["achievements"],
): { key: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const a of achievements) {
    let t = a.type;
    if (t.startsWith("score_milestone_")) t = `score_${t.slice("score_milestone_".length)}`;
    else if (t.startsWith("perfect_round_milestone_")) {
      t = `perfect_rd_${t.slice("perfect_round_milestone_".length)}`;
    }
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts.entries()].map(([key, count]) => {
    let label = ACHIEVEMENT_NAMES[key];
    if (!label) {
      if (key.startsWith("score_")) {
        const val = Number(key.slice("score_".length));
        label = `🏆 ${Number.isFinite(val) ? val.toLocaleString("en-US") : key} Pts`;
      } else if (key.startsWith("perfect_rd_")) {
        label = `💯 ${key.slice("perfect_rd_".length)} Perfect Rds`;
      } else {
        label = key
          .split("_")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ");
      }
    }
    return { key, label, count };
  });
}

export function PlayerProfileView({
  discordId,
  onBack,
  onUnauthorized,
}: {
  discordId: string;
  onBack: () => void;
  onUnauthorized: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfileResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<PlayerProfileResponse>(`/api/players/${encodeURIComponent(discordId)}`)
      .then((res) => {
        if (!cancelled) {
          setProfile(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof UnauthorizedError) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : "Player not found");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [discordId]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-32 animate-pulse rounded-2xl border border-[#d8aa5b]/20 bg-[#251c12]/60" />
        <div className="h-44 animate-pulse rounded-2xl border border-[#d8aa5b]/20 bg-[#251c12]/60" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#f2d28b]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to roster
        </button>
        <div className="rounded-2xl border border-rose-500/30 bg-rose-950/35 p-5 text-center text-sm text-rose-200">
          {error ?? "Player not found"}
        </div>
      </div>
    );
  }

  const s = profile.stats;
  const bestDisplay = s.best_score ?? profile.legacyBest ?? "—";
  const badgeGroups = groupAchievements(profile.achievements);
  const teamRecord = `${s.team_wins}W – ${s.team_losses}L${s.team_ties ? ` – ${s.team_ties}T` : ""}`;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pb-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#d8aa5b]/30 bg-[#1c150d]/90 px-3 py-1.5 text-xs font-semibold text-[#f4ead5] hover:border-[#f2d28b]/55"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-[#f2d28b]" />
          Players
        </button>
        <div className="flex items-center gap-1.5">
          {profile.isBungus && (
            <span className="rounded-full border border-rose-400/45 bg-rose-950/75 px-2.5 py-0.5 text-xs font-semibold text-rose-200">
              💩 Bungus Jones
            </span>
          )}
          <TeamBadge team={profile.currentTeam} />
        </div>
      </div>

      <CartoucheCard
        variant={profile.isBungus ? "kraken" : "gold"}
        scaleBar
        className="mt-3"
      >
        <div className="pointer-events-none absolute top-2 right-2 opacity-20">
          {profile.isBungus ? (
            <KrakenTentacles />
          ) : (
            <MarinersCompassRose heading={52} size={68} />
          )}
        </div>
        <div className="relative z-10 p-4">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#f4ead5]">
            👤 {profile.username}
            <SexiestMarker active={profile.isSexiest} />
          </h2>
          <p className="mt-0.5 text-xs text-[#c7b89c]">
            Total cumulative points:{" "}
            <span className="font-mono font-semibold text-[#f2d28b]">
              {s.total_score.toLocaleString("en-US")}
            </span>
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-[#d8aa5b]/25 bg-black/25 p-2.5 text-center">
              <div className="font-mono text-base font-bold text-[#f7d88a]">{bestDisplay}</div>
              <div className="text-[10px] text-[#baa98c]">Personal Best</div>
            </div>
            <div className="rounded-xl border border-[#d8aa5b]/25 bg-black/25 p-2.5 text-center">
              <div className="font-mono text-base font-bold text-emerald-300">
                {s.rolling_avg.toFixed(1)}
              </div>
              <div className="text-[10px] text-[#baa98c]">30-Day Avg</div>
            </div>
            <div className="rounded-xl border border-[#d8aa5b]/25 bg-black/25 p-2.5 text-center">
              <div className="font-mono text-base font-bold text-orange-200">🔥 {s.streak}d</div>
              <div className="text-[10px] text-[#baa98c]">Streak</div>
            </div>
            <div className="rounded-xl border border-[#d8aa5b]/25 bg-black/25 p-2.5 text-center">
              <div className="font-mono text-base font-bold text-[#f4ead5]">{s.games_played}</div>
              <div className="text-[10px] text-[#baa98c]">Games</div>
            </div>
            <div className="rounded-xl border border-[#d8aa5b]/25 bg-black/25 p-2.5 text-center">
              <div className="font-mono text-base font-bold text-[#f4ead5]">
                {s.avg_score.toFixed(1)}
              </div>
              <div className="text-[10px] text-[#baa98c]">All-Time Avg</div>
            </div>
            <div className="rounded-xl border border-[#d8aa5b]/25 bg-black/25 p-2.5 text-center">
              <div className="font-mono text-sm font-bold text-sky-200">
                {profile.teamBattleActive ? `⚔️ ${teamRecord}` : "—"}
              </div>
              <div className="text-[10px] text-[#baa98c]">Team Record</div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2 text-xs text-[#f4ead5]">
            <span className="rounded-lg border border-[#d8aa5b]/20 bg-black/25 px-2.5 py-1">
              💯 {s.perfect_rounds} Perfect Rds
            </span>
            <span className="rounded-lg border border-[#d8aa5b]/20 bg-black/25 px-2.5 py-1">
              🦃 {s.turkeys} Turkeys
            </span>
            <span className="rounded-lg border border-[#d8aa5b]/20 bg-black/25 px-2.5 py-1">
              🎯 {s.perfect_scores} Perfect 1000s
            </span>
            <span className="rounded-lg border border-[#d8aa5b]/20 bg-black/25 px-2.5 py-1">
              🫗 {s.fumbles} Fumbles
            </span>
            <span className="rounded-lg border border-[#d8aa5b]/20 bg-black/25 px-2.5 py-1">
              😏 {s.nice_count} Sixty-Nines
            </span>
          </div>
        </div>
      </CartoucheCard>

      <ScoreHistoryCard
        games={profile.recentGames}
        today={profile.today}
        currentWeekPeriod={profile.currentWeekPeriod}
        className="mt-4"
      />

      <CartoucheCard className="mt-4 p-4">
        <h3 className="font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
          🏆 Achievements ({profile.achievements.length})
        </h3>
        {badgeGroups.length === 0 ? (
          <p className="mt-2 text-xs text-[#baa98c]">No achievements unlocked yet.</p>
        ) : (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {badgeGroups.map((b) => (
              <span
                key={b.key}
                className="inline-flex items-center gap-1 rounded-full border border-[#d8aa5b]/40 bg-[#2a2015]/85 px-2.5 py-1 text-xs font-semibold text-[#f4ead5] shadow-[inset_0_1px_0_rgba(242,210,139,0.16)]"
              >
                <span>{b.label}</span>
                {b.count > 1 && (
                  <span className="font-mono text-[11px] text-[#f7d88a]">×{b.count}</span>
                )}
              </span>
            ))}
          </div>
        )}
      </CartoucheCard>

      <SailingShipDivider label="Ship's Log" />

      <div>
        <h3 className="mb-2 px-1 font-display text-xs font-bold tracking-wider text-[#f2d28b] uppercase">
          📜 Recent Games ({profile.recentGames.length})
        </h3>
        <CartoucheCard scaleBar>
          <div className="divide-y divide-[#d8aa5b]/12">
            {profile.recentGames.slice(0, 30).map((g) => (
              <div key={g.gameDate} className="flex flex-col gap-1.5 px-3.5 py-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#d9cdb7]">
                    {fmtShortDayDate(g.gameDate)}
                  </span>
                  <span className="font-mono text-sm font-bold text-[#f2d28b] tabular-nums">
                    {g.finalScore}
                  </span>
                </div>
                <RoundPills rounds={g.rounds} roundEmojis={g.roundEmojis} compact />
              </div>
            ))}
            {profile.recentGames.length === 0 && (
              <div className="p-5 text-center text-xs text-[#baa98c]">
                No live games recorded yet.
              </div>
            )}
          </div>
        </CartoucheCard>
      </div>
    </motion.div>
  );
}
