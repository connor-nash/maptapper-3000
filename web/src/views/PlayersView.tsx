import { Search, Users } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { apiFetch, UnauthorizedError } from "../api";
import {
  CartoucheCard,
  KrakenTentacles,
  MarinersCompassRose,
  SailingShipDivider,
} from "../components/NauticalArt";
import { SexiestMarker, TeamBadge } from "../components/RoundPills";
import { PlayersListResponse } from "../types";

export function PlayersView({
  onSelectPlayer,
  onUnauthorized,
}: {
  onSelectPlayer: (discordId: string) => void;
  onUnauthorized: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PlayersListResponse | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiFetch<PlayersListResponse>("/api/players")
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof UnauthorizedError) {
          onUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load players");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const list = data?.players ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => p.username.toLowerCase().includes(q));
  }, [data, query]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-24 animate-pulse rounded-2xl border border-[#d8aa5b]/20 bg-[#251c12]/60" />
        <div className="h-64 animate-pulse rounded-2xl border border-[#d8aa5b]/20 bg-[#251c12]/60" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-950/35 p-5 text-center text-sm text-rose-200">
        {error}
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pb-4">
      <CartoucheCard scaleBar className="p-3.5">
        <div className="pointer-events-none absolute -top-2 right-2 opacity-20">
          <MarinersCompassRose heading={35} size={58} />
        </div>
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#f2d28b]" />
            <h2 className="font-display text-sm font-bold tracking-wide text-[#f4ead5]">
              Player Roster ({filtered.length})
            </h2>
          </div>
          <span className="text-[11px] text-[#baa98c]">Tap for stats &amp; games</span>
        </div>
        <div className="relative z-10 mt-2.5">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#d8aa5b]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search player name..."
            className="w-full rounded-xl border border-[#d8aa5b]/25 bg-black/35 py-2 pr-3 pl-9 text-sm text-[#f4ead5] placeholder:text-[#8c7e65] focus:border-[#f2d28b]/60 focus:outline-none"
          />
        </div>
      </CartoucheCard>

      <SailingShipDivider label="Explorers" />

      <CartoucheCard scaleBar>
        <div className="divide-y divide-[#d8aa5b]/12">
          {filtered.map((p) => (
            <button
              key={p.discordId}
              type="button"
              onClick={() => onSelectPlayer(p.discordId)}
              className={`relative flex w-full items-center justify-between gap-2 overflow-hidden px-4 py-3 text-left transition ${
                p.isBungus
                  ? "bg-rose-950/35 hover:bg-rose-950/50"
                  : "hover:bg-[#d8aa5b]/[0.06]"
              }`}
            >
              {p.isBungus && <KrakenTentacles className="absolute -right-2 -bottom-2 opacity-40" />}
              <div className="relative z-10 min-w-0">
                <div className="flex items-center gap-1.5">
                  <TeamBadge team={p.currentTeam} compact />
                  <span className="truncate text-sm font-semibold text-[#f4ead5]">
                    {p.username}
                    <SexiestMarker active={p.isSexiest} />
                  </span>
                  {p.isBungus && (
                    <span className="rounded-full border border-rose-400/45 bg-rose-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                      💩 Bungus
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-[#baa98c]">
                  {p.stats.games_played} games · Best {p.stats.best_score ?? "—"} · 🔥{" "}
                  {p.stats.streak}d streak
                </div>
              </div>
              <div className="relative z-10 shrink-0 text-right">
                <div className="font-mono text-sm font-bold text-[#f2d28b] tabular-nums">
                  {p.stats.rolling_avg.toFixed(1)}
                </div>
                <div className="text-[10px] text-[#baa98c]">30d avg</div>
              </div>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="p-6 text-center text-xs text-[#baa98c]">
              No players match your search.
            </div>
          )}
        </div>
      </CartoucheCard>
    </motion.div>
  );
}
