import { motion } from "motion/react";

type ClashLeader = "magma" | "ocean" | "tie";

export function ClashBattlefieldBackdrop({ leader }: { leader: ClashLeader }) {
  const magmaStrong = leader === "magma" || leader === "tie";
  const oceanStrong = leader === "ocean" || leader === "tie";

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl select-none">
      {/* Magma Left Flank: Erupting Volcano + Lava Rivers + Ejected Arcs */}
      <svg
        viewBox="0 0 210 130"
        preserveAspectRatio="xMinYMax slice"
        className={`absolute bottom-0 left-0 h-full w-[56%] transition-opacity duration-500 ${
          magmaStrong ? "opacity-95" : "opacity-65"
        }`}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="calderaGlow" cx="38%" cy="34%" r="48%">
            <stop offset="0%" stopColor="#fbbf24" stopOpacity={magmaStrong ? "0.7" : "0.4"} />
            <stop offset="50%" stopColor="#ea580c" stopOpacity={magmaStrong ? "0.42" : "0.22"} />
            <stop offset="100%" stopColor="#7f1d1d" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="volcanoSlope" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b120e" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#140708" stopOpacity="0.98" />
          </linearGradient>
        </defs>

        <circle
          cx="78"
          cy="44"
          r={magmaStrong ? 54 : 42}
          fill="url(#calderaGlow)"
          className="animate-caldera-pulse"
        />

        {/* Arcing lava bombs ejected out of the crater */}
        <g className="animate-lava-bomb-l">
          <circle cx="72" cy="36" r="2.8" fill="#fde047" />
          <circle cx="68" cy="39" r="1.8" fill="#fb923c" />
        </g>
        <g className="animate-lava-bomb-r" style={{ animationDelay: "0.9s" }}>
          <circle cx="84" cy="36" r="2.6" fill="#fde047" />
          <circle cx="89" cy="39" r="1.7" fill="#ef4444" />
        </g>
        {magmaStrong && (
          <>
            <g className="animate-lava-bomb-l" style={{ animationDelay: "1.6s" }}>
              <circle cx="76" cy="35" r="2.4" fill="#fbbf24" />
            </g>
            <g className="animate-lava-bomb-r" style={{ animationDelay: "2.3s" }}>
              <circle cx="81" cy="35" r="2.2" fill="#fb923c" />
            </g>
          </>
        )}

        {/* Volcano mountain cone */}
        <path
          d="M-8 130 L34 74 L63 40 L74 44 L83 44 L93 40 L124 78 L178 130 Z"
          fill="url(#volcanoSlope)"
          stroke="#ef4444"
          strokeOpacity={magmaStrong ? "0.45" : "0.25"}
          strokeWidth="1.2"
        />
        {/* Molten crater rim */}
        <path
          d="M64 41 Q78 48 92 41"
          stroke="#fbbf24"
          strokeWidth={magmaStrong ? "3.2" : "2.2"}
          strokeLinecap="round"
          className="animate-caldera-pulse"
        />

        {/* Branching magma flows down slope */}
        <path
          d="M73 45 C 68 62, 54 74, 48 94 C 42 108, 28 118, 18 130"
          stroke="#fb923c"
          strokeWidth={magmaStrong ? "3" : "2"}
          strokeLinecap="round"
          className="animate-caldera-pulse"
        />
        <path
          d="M82 45 C 88 64, 102 74, 110 95 C 118 110, 134 118, 148 130"
          stroke="#f97316"
          strokeWidth={magmaStrong ? "2.6" : "1.8"}
          strokeLinecap="round"
          className="animate-caldera-pulse"
        />
        <path
          d="M77 48 C 76 68, 70 86, 76 108 C 80 118, 78 124, 79 130"
          stroke="#fde047"
          strokeOpacity="0.7"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>

      {/* Ocean Right Flank: Layered Crashing Whitecap Waves + Sea Spray */}
      <svg
        viewBox="0 0 210 130"
        preserveAspectRatio="xMaxYMax slice"
        className={`absolute right-0 bottom-0 h-full w-[56%] transition-opacity duration-500 ${
          oceanStrong ? "opacity-95" : "opacity-65"
        }`}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="oceanSprayGlow" cx="62%" cy="46%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity={oceanStrong ? "0.45" : "0.24"} />
            <stop offset="100%" stopColor="#082f49" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="swellBack" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#082f49" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="swellFront" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#0c1b2e" stopOpacity="0.98" />
          </linearGradient>
        </defs>

        <circle cx="132" cy="64" r="56" fill="url(#oceanSprayGlow)" />

        {/* Back swell */}
        <g className={oceanStrong ? "animate-wave-crash" : "animate-wave-slow"}>
          <path
            d="M42 130 C 66 86, 98 46, 134 42 C 118 56, 118 76, 146 74 C 170 72, 192 50, 218 52 L 218 130 Z"
            fill="url(#swellBack)"
          />
          <path
            d="M134 42 C 118 54, 114 68, 126 76"
            stroke="#bae6fd"
            strokeOpacity="0.7"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>

        {/* Front crashing curl + sea spray droplets */}
        <g
          className="animate-wave-crash"
          style={{ animationDuration: oceanStrong ? "3.4s" : "4.8s" }}
        >
          <path
            d="M28 130 C 56 102, 86 64, 118 58 C 102 72, 106 90, 136 88 C 166 86, 188 66, 218 70 L 218 130 Z"
            fill="url(#swellFront)"
          />
          <path
            d="M118 58 C 102 68, 98 84, 114 91 C 128 96, 144 90, 152 84"
            stroke="#e0f2fe"
            strokeOpacity={oceanStrong ? "0.9" : "0.6"}
            strokeWidth={oceanStrong ? "3" : "2"}
            strokeLinecap="round"
          />
        </g>

        {/* Sea spray mist bursts */}
        <g className="animate-spray-mist">
          <circle cx="110" cy="48" r="2.2" fill="#e0f2fe" />
          <circle cx="101" cy="54" r="1.6" fill="#7dd3fc" />
          <circle cx="122" cy="39" r="1.8" fill="#bae6fd" />
        </g>
        {oceanStrong && (
          <g className="animate-spray-mist" style={{ animationDelay: "1.1s" }}>
            <circle cx="94" cy="46" r="2" fill="#e0f2fe" />
            <circle cx="116" cy="34" r="1.5" fill="#7dd3fc" />
            <circle cx="132" cy="32" r="2.1" fill="#e0f2fe" />
          </g>
        )}
      </svg>

      {/* Center Steam & Collision Sparks around the VS Shield */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        <svg width="76" height="76" viewBox="0 0 76 76" fill="none" aria-hidden="true">
          <g className="animate-steam-wisp">
            <circle cx="32" cy="44" r="7" fill="#e2e8f0" fillOpacity="0.16" />
            <circle cx="44" cy="40" r="6" fill="#f8fafc" fillOpacity="0.14" />
            <circle cx="38" cy="24" r="1.8" fill="#fde047" fillOpacity="0.85" />
            <circle cx="46" cy="29" r="1.5" fill="#7dd3fc" fillOpacity="0.85" />
          </g>
          <g className="animate-steam-wisp" style={{ animationDelay: "1.4s" }}>
            <circle cx="38" cy="46" r="8" fill="#cbd5e1" fillOpacity="0.14" />
            <circle cx="29" cy="28" r="1.6" fill="#fb923c" fillOpacity="0.85" />
            <circle cx="41" cy="20" r="1.4" fill="#e0f2fe" fillOpacity="0.85" />
          </g>
        </svg>
      </div>
    </div>
  );
}

export function ElementalTugOfWarBar({
  magmaPct,
  leader,
}: {
  magmaPct: number;
  leader: ClashLeader;
}) {
  return (
    <div className="relative mt-3.5">
      <div className="relative h-4.5 w-full overflow-hidden rounded-full border border-[#d4a853]/40 bg-gradient-to-l from-sky-600 via-blue-700 to-cyan-500 shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]">
        {/* Flowing ocean surf ribbon surging leftward across ocean side */}
        <div
          className="animate-tide-surge absolute inset-y-0 left-0 flex w-[200%] opacity-60"
          style={{ animationDuration: leader === "ocean" ? "4.2s" : "6s" }}
        >
          <svg viewBox="0 0 240 20" preserveAspectRatio="none" className="h-full w-1/2" fill="none">
            <path
              d="M0 11 Q 15 4, 30 11 T 60 11 T 90 11 T 120 11 T 150 11 T 180 11 T 210 11 T 240 11"
              stroke="#e0f2fe"
              strokeWidth="2.2"
            />
            <circle cx="45" cy="7" r="1.5" fill="#bae6fd" />
            <circle cx="135" cy="14" r="1.4" fill="#e0f2fe" />
            <circle cx="205" cy="6" r="1.5" fill="#bae6fd" />
          </svg>
          <svg viewBox="0 0 240 20" preserveAspectRatio="none" className="h-full w-1/2" fill="none">
            <path
              d="M0 11 Q 15 4, 30 11 T 60 11 T 90 11 T 120 11 T 150 11 T 180 11 T 210 11 T 240 11"
              stroke="#e0f2fe"
              strokeWidth="2.2"
            />
            <circle cx="45" cy="7" r="1.5" fill="#bae6fd" />
            <circle cx="135" cy="14" r="1.4" fill="#e0f2fe" />
            <circle cx="205" cy="6" r="1.5" fill="#bae6fd" />
          </svg>
        </div>

        {/* Flowing molten lava bar pushing rightward */}
        <motion.div
          className="relative h-full overflow-hidden bg-gradient-to-r from-red-700 via-orange-500 to-amber-400"
          initial={false}
          animate={{ width: `${magmaPct}%` }}
          transition={{ type: "spring", stiffness: 220, damping: 24 }}
        >
          <div
            className="animate-lava-flow absolute inset-y-0 left-0 flex w-[200%] opacity-75"
            style={{ animationDuration: leader === "magma" ? "4.2s" : "6.2s" }}
          >
            <svg viewBox="0 0 240 20" preserveAspectRatio="none" className="h-full w-1/2" fill="none">
              <path
                d="M0 10 C 20 3, 40 17, 60 10 C 80 3, 100 17, 120 10 C 140 3, 160 17, 180 10 C 200 3, 220 17, 240 10"
                stroke="#fef08a"
                strokeWidth="2.4"
              />
              <circle cx="32" cy="13" r="1.6" fill="#fef08a" />
              <circle cx="108" cy="6" r="1.5" fill="#fde047" />
              <circle cx="194" cy="14" r="1.7" fill="#fef08a" />
            </svg>
            <svg viewBox="0 0 240 20" preserveAspectRatio="none" className="h-full w-1/2" fill="none">
              <path
                d="M0 10 C 20 3, 40 17, 60 10 C 80 3, 100 17, 120 10 C 140 3, 160 17, 180 10 C 200 3, 220 17, 240 10"
                stroke="#fef08a"
                strokeWidth="2.4"
              />
              <circle cx="32" cy="13" r="1.6" fill="#fef08a" />
              <circle cx="108" cy="6" r="1.5" fill="#fde047" />
              <circle cx="194" cy="14" r="1.7" fill="#fef08a" />
            </svg>
          </div>
        </motion.div>

        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/30" />
      </div>

      {/* Live Steam & Spark Clash Point */}
      <motion.div
        className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
        initial={false}
        animate={{ left: `${magmaPct}%` }}
        transition={{ type: "spring", stiffness: 220, damping: 24 }}
      >
        <div className="relative flex h-6 w-3 items-center justify-center">
          <div className="h-5 w-1.5 rounded-full bg-white shadow-[0_0_12px_#fde047,0_0_18px_#38bdf8]" />
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            className="animate-steam-wisp absolute -top-5"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="14" cy="18" r="3" fill="#f8fafc" fillOpacity="0.45" />
            <circle cx="10" cy="12" r="1.4" fill="#fde047" />
            <circle cx="19" cy="11" r="1.4" fill="#7dd3fc" />
          </svg>
        </div>
      </motion.div>
    </div>
  );
}

export function ElementalTeamCardCrest({
  teamKey,
  dominant = false,
}: {
  teamKey: "magma" | "ocean";
  dominant?: boolean;
}) {
  if (teamKey === "magma") {
    return (
      <div
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${
          dominant ? "opacity-90" : "opacity-55"
        }`}
        aria-hidden="true"
      >
        <div
          className="animate-lava-flow absolute inset-0 flex w-[200%]"
          style={{ animationDuration: dominant ? "5s" : "8s" }}
        >
          {[0, 1].map((copy) => (
            <svg
              key={copy}
              viewBox="0 0 300 60"
              preserveAspectRatio="none"
              className="h-full w-1/2"
              fill="none"
            >
              <path
                d="M0 44 Q 35 28, 70 42 T 150 38 T 230 44 T 300 40 L 300 60 L 0 60 Z"
                fill="#7f1d1d"
                fillOpacity="0.42"
              />
              <path
                d="M0 45 Q 35 29, 70 43 T 150 39 T 230 45 T 300 41"
                stroke="#f97316"
                strokeWidth={dominant ? "2.4" : "1.6"}
              />
              <path
                d="M25 52 Q 65 36, 115 50 T 215 46 T 300 52"
                stroke="#fde047"
                strokeOpacity="0.55"
                strokeWidth="1.2"
              />
              <circle cx="84" cy="24" r="1.6" fill="#fbbf24" fillOpacity="0.7" />
              <circle cx="198" cy="18" r="1.8" fill="#fb923c" fillOpacity="0.7" />
            </svg>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${
        dominant ? "opacity-90" : "opacity-55"
      }`}
      aria-hidden="true"
    >
      <div
        className="animate-tide-surge absolute inset-0 flex w-[200%]"
        style={{ animationDuration: dominant ? "4.6s" : "7.5s" }}
      >
        {[0, 1].map((copy) => (
          <svg
            key={copy}
            viewBox="0 0 300 60"
            preserveAspectRatio="none"
            className="h-full w-1/2"
            fill="none"
          >
            <path
              d="M0 42 Q 30 26, 60 40 T 120 38 T 180 42 T 240 36 T 300 42 L 300 60 L 0 60 Z"
              fill="#0369a1"
              fillOpacity="0.4"
            />
            <path
              d="M0 42 Q 30 26, 60 40 T 120 38 T 180 42 T 240 36 T 300 42"
              stroke="#7dd3fc"
              strokeWidth={dominant ? "2.4" : "1.6"}
            />
            <circle cx="52" cy="24" r="1.6" fill="#e0f2fe" fillOpacity="0.75" className="animate-sea-bubble" />
            <circle cx="164" cy="20" r="1.8" fill="#bae6fd" fillOpacity="0.7" className="animate-sea-bubble" />
            <circle cx="248" cy="26" r="1.4" fill="#e0f2fe" fillOpacity="0.75" className="animate-sea-bubble" />
          </svg>
        ))}
      </div>
    </div>
  );
}
