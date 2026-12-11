import { ExternalLink, Map, Swords, User } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, UnauthorizedError } from "./api";
import { bootstrapViewerAuth, clearAccessKey } from "./auth";
import { LockedScreen } from "./components/LockedScreen";
import { CoordinateDegreeStrip, MarinersCompassRose } from "./components/NauticalArt";
import { ThemeBackdrop } from "./components/ThemeBackdrop";
import { MetaResponse } from "./types";
import { BoardsView, BoardTab } from "./views/BoardsView";
import { PlayerProfileView } from "./views/PlayerProfileView";
import { PlayersView } from "./views/PlayersView";
import { TeamBattleView } from "./views/TeamBattleView";

type ParsedRoute =
  | { section: "boards"; board: BoardTab; param: string | null }
  | { section: "teams"; weekParam: string | null; query: URLSearchParams }
  | { section: "players" }
  | { section: "player"; discordId: string };

function parseLocation(loc: { pathname: string; search: string }): ParsedRoute {
  const parts = loc.pathname.split("/").filter(Boolean);
  const query = new URLSearchParams(loc.search);
  const head = parts[0]?.toLowerCase() ?? "daily";
  const tail = parts[1] ? decodeURIComponent(parts[1]) : null;

  if (head === "weekly") return { section: "boards", board: "weekly", param: tail };
  if (head === "monthly") return { section: "boards", board: "monthly", param: tail };
  if (head === "alltime") return { section: "boards", board: "alltime", param: null };
  if (head === "handicap") return { section: "boards", board: "handicap", param: tail };
  if (head === "teams") return { section: "teams", weekParam: tail, query };
  if (head === "players") return { section: "players" };
  if (head === "player" && tail) return { section: "player", discordId: tail };
  return { section: "boards", board: "daily", param: head === "daily" ? tail : null };
}

export function App() {
  const [authTick, setAuthTick] = useState(0);
  const [locked, setLocked] = useState(() => !bootstrapViewerAuth().accessKey);
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [compassHeading, setCompassHeading] = useState(18);
  const [routeLoc, setRouteLoc] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));

  useEffect(() => {
    const onPopState = () => {
      setRouteLoc({ pathname: window.location.pathname, search: window.location.search });
      setCompassHeading((h) => h + 37);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const loadMeta = useCallback(() => {
    setMetaError(null);
    apiFetch<MetaResponse>("/api/meta")
      .then((res) => {
        setMeta(res);
        setLocked(false);
      })
      .catch((err) => {
        if (err instanceof UnauthorizedError) {
          clearAccessKey();
          setLocked(true);
          return;
        }
        setMetaError(err instanceof Error ? err.message : "Unable to connect");
      });
  }, []);

  useEffect(() => {
    if (!locked) {
      loadMeta();
    }
  }, [locked, authTick, loadMeta]);

  const navigate = useCallback((targetPath: string) => {
    const url = new URL(targetPath, window.location.origin);
    if (
      url.pathname === window.location.pathname &&
      url.search === window.location.search
    ) {
      return;
    }
    window.history.pushState(null, "", `${url.pathname}${url.search}`);
    setRouteLoc({ pathname: url.pathname, search: url.search });
    setCompassHeading((h) => h + 42);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleUnauthorized = useCallback(() => {
    clearAccessKey();
    setLocked(true);
  }, []);

  const route = parseLocation(routeLoc);
  const themeMode = route.section === "teams" ? "clash" : "topo";

  if (locked) {
    return (
      <div className="relative min-h-[100dvh] text-[#f4ead5]">
        <ThemeBackdrop mode="topo" />
        <LockedScreen
          onRetry={() => {
            setLocked(false);
            setAuthTick((t) => t + 1);
          }}
        />
      </div>
    );
  }

  const showTeamNav = Boolean(meta?.teamBattleActive || meta?.latestTeamWeek);
  const isNautical = themeMode === "topo";

  return (
    <div
      className={`relative min-h-[100dvh] ${
        isNautical ? "text-[#f4ead5]" : "text-[#f4efe2]"
      }`}
    >
      <ThemeBackdrop mode={themeMode} />

      <div className="relative z-10 mx-auto flex min-h-[100dvh] max-w-md flex-col">
        <header
          className={`sticky top-0 z-30 border-b backdrop-blur-md ${
            isNautical
              ? "border-[#d8aa5b]/25 bg-[#140f0a]/90"
              : "border-white/10 bg-[#08130f]/80"
          }`}
        >
          {isNautical && <CoordinateDegreeStrip />}
          <div className="flex items-center justify-between gap-2 px-4 pt-[max(0.6rem,env(safe-area-inset-top))] pb-2.5">
            <button
              type="button"
              onClick={() => navigate("/daily")}
              className="flex items-center gap-2.5 text-left"
            >
              <MarinersCompassRose heading={compassHeading} size={36} className="shrink-0" />
              <div>
                <div className="font-display text-sm font-bold tracking-wider text-[#f4ead5]">
                  MAPTAPPER 3000
                </div>
                <div
                  className={`text-[10px] tracking-wide ${
                    isNautical ? "text-[#d8aa5b]/80" : "text-slate-400"
                  }`}
                >
                  {isNautical ? "Explorer Scoreboard" : "Team Battle Arena"}
                </div>
              </div>
            </button>

            <a
              href="https://www.maptap.gg"
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                isNautical
                  ? "border-[#d8aa5b]/40 bg-[#251c12]/85 text-[#f2d28b] hover:bg-[#332618]"
                  : "border-emerald-400/30 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20"
              }`}
            >
              <span>maptap.gg</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </header>

        <main className="flex-1 px-3.5 pt-3 pb-24">
          {metaError ? (
            <div className="mt-6 rounded-2xl border border-rose-500/30 bg-rose-950/30 p-5 text-center text-sm text-rose-200">
              {metaError}
              <button
                type="button"
                onClick={loadMeta}
                className="mt-3 block w-full rounded-xl bg-white/10 py-2 text-xs font-semibold text-white"
              >
                Retry
              </button>
            </div>
          ) : !meta ? (
            <div className="mt-4 space-y-3">
              <div className="h-10 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
              <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
              <div className="h-48 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
            </div>
          ) : route.section === "boards" ? (
            <BoardsView
              board={route.board}
              param={route.param}
              meta={meta}
              compassHeading={compassHeading}
              onNavigate={navigate}
              onUnauthorized={handleUnauthorized}
            />
          ) : route.section === "teams" ? (
            <TeamBattleView
              weekParam={route.weekParam}
              initialQuery={route.query}
              meta={meta}
              onNavigate={navigate}
              onUnauthorized={handleUnauthorized}
            />
          ) : route.section === "players" ? (
            <PlayersView
              onSelectPlayer={(did) => navigate(`/player/${encodeURIComponent(did)}`)}
              onUnauthorized={handleUnauthorized}
            />
          ) : (
            <PlayerProfileView
              discordId={route.discordId}
              onBack={() => navigate("/players")}
              onUnauthorized={handleUnauthorized}
            />
          )}
        </main>

        <nav
          className={`fixed right-0 bottom-0 left-0 z-30 mx-auto max-w-md border-t px-3 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] backdrop-blur-lg ${
            isNautical
              ? "border-[#d8aa5b]/25 bg-[#110c07]/94"
              : "border-white/12 bg-[#07110d]/92"
          }`}
        >
          <div className={`grid gap-1.5 ${showTeamNav ? "grid-cols-3" : "grid-cols-2"}`}>
            <button
              type="button"
              onClick={() => navigate("/daily")}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                route.section === "boards"
                  ? "border border-[#d8aa5b]/50 bg-[#2a2015] text-[#f2d28b] shadow-[inset_0_1px_0_rgba(242,210,139,0.2)]"
                  : "text-[#a99b82] hover:text-[#f4ead5]"
              }`}
            >
              <Map className="h-4 w-4" />
              <span>Boards</span>
            </button>

            {showTeamNav && (
              <button
                type="button"
                onClick={() => navigate("/teams")}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  route.section === "teams"
                    ? "border border-[#d4a853]/40 bg-gradient-to-r from-red-500/20 to-sky-500/20 text-[#f7d88a]"
                    : "text-[#a99b82] hover:text-[#f4ead5]"
                }`}
              >
                <Swords className="h-4 w-4" />
                <span>Team Battle</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate("/players")}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                route.section === "players" || route.section === "player"
                  ? "border border-[#d8aa5b]/50 bg-[#2a2015] text-[#f2d28b] shadow-[inset_0_1px_0_rgba(242,210,139,0.2)]"
                  : "text-[#a99b82] hover:text-[#f4ead5]"
              }`}
            >
              <User className="h-4 w-4" />
              <span>Players</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
