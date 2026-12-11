import { AnimatePresence, motion } from "motion/react";

const EMBER_SEEDS = [
  { left: "6%", bottom: "6%", size: 4, dur: "4.6s", delay: "0s" },
  { left: "14%", bottom: "12%", size: 3, dur: "5.4s", delay: "0.9s" },
  { left: "22%", bottom: "4%", size: 5, dur: "6.1s", delay: "1.8s" },
  { left: "31%", bottom: "15%", size: 3, dur: "4.8s", delay: "0.4s" },
  { left: "39%", bottom: "8%", size: 4, dur: "5.7s", delay: "2.3s" },
  { left: "11%", bottom: "26%", size: 2.5, dur: "4.2s", delay: "1.4s" },
  { left: "27%", bottom: "30%", size: 3.5, dur: "5.1s", delay: "2.9s" },
];

const RHUMB_ANGLES = Array.from({ length: 16 }, (_, i) => (i * 22.5 * Math.PI) / 180);

export function ThemeBackdrop({ mode }: { mode: "topo" | "clash" }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none">
      <AnimatePresence mode="wait">
        {mode === "topo" ? (
          <motion.div
            key="topo"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0 bg-[#120e09]"
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 22% 14%, rgba(216, 170, 91, 0.16), transparent 48%), radial-gradient(circle at 84% 26%, rgba(45, 212, 191, 0.08), transparent 45%), radial-gradient(circle at 50% 82%, rgba(180, 110, 42, 0.12), transparent 55%)",
              }}
            />
            <div
              className="absolute inset-0"
              style={{ boxShadow: "inset 0 0 115px rgba(0, 0, 0, 0.88)" }}
            />

            <svg
              className="absolute inset-0 h-full w-full opacity-[0.23]"
              viewBox="0 0 430 900"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
            >
              {/* Longitude / Latitude chart grid */}
              <g stroke="#d8aa5b" strokeOpacity="0.16" strokeWidth="0.7" strokeDasharray="3 7">
                <line x1="0" y1="150" x2="430" y2="150" />
                <line x1="0" y1="310" x2="430" y2="310" />
                <line x1="0" y1="470" x2="430" y2="470" />
                <line x1="0" y1="630" x2="430" y2="630" />
                <line x1="0" y1="790" x2="430" y2="790" />
                <line x1="85" y1="0" x2="85" y2="900" />
                <line x1="215" y1="0" x2="215" y2="900" />
                <line x1="345" y1="0" x2="345" y2="900" />
              </g>

              {/* Radiating 16-point rhumb-line network */}
              <g stroke="#d8aa5b" strokeOpacity="0.22" strokeWidth="0.75">
                {RHUMB_ANGLES.map((ang, idx) => (
                  <line
                    key={idx}
                    x1="215"
                    y1="310"
                    x2={215 + Math.cos(ang) * 560}
                    y2={310 + Math.sin(ang) * 560}
                  />
                ))}
                <circle cx="215" cy="310" r="95" strokeDasharray="4 4" />
                <circle cx="215" cy="310" r="165" strokeOpacity="0.15" />
                <circle cx="72" cy="735" r="78" strokeOpacity="0.16" strokeDasharray="3 5" />
              </g>

              {/* Coastline shoals & topographic elevation contours */}
              <g stroke="#2dd4bf" strokeOpacity="0.4" strokeWidth="1">
                <path d="M-30 140 C 45 105, 118 175, 195 135 C 265 100, 345 145, 455 110" />
                <path d="M-40 165 C 40 132, 122 202, 205 162 C 275 128, 355 170, 460 136" />
                <path d="M-35 585 C 60 545, 130 620, 230 580 C 315 545, 390 605, 465 568" />
                <path d="M-30 612 C 65 574, 140 648, 242 608 C 325 575, 395 632, 470 596" />
              </g>

              <g stroke="#d8aa5b" strokeOpacity="0.42" strokeWidth="0.95">
                <ellipse cx="78" cy="390" rx="110" ry="62" transform="rotate(-18 78 390)" />
                <ellipse cx="78" cy="390" rx="74" ry="40" transform="rotate(-18 78 390)" />
                <ellipse cx="78" cy="390" rx="40" ry="20" transform="rotate(-18 78 390)" />
                <ellipse cx="360" cy="705" rx="122" ry="68" transform="rotate(14 360 705)" />
                <ellipse cx="360" cy="705" rx="82" ry="44" transform="rotate(14 360 705)" />
              </g>

              {/* Distant dotted sea voyage + tall ship vignette */}
              <path
                d="M270 218 Q 325 190, 382 224"
                stroke="#f2d28b"
                strokeOpacity="0.45"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />
              <g className="animate-ship-bob" transform="translate(318, 178)">
                <path d="M4 22 L34 22 L30 27 L8 27 Z" fill="#d8aa5b" fillOpacity="0.45" />
                <line x1="12" y1="22" x2="12" y2="10" stroke="#f2d28b" strokeWidth="1" />
                <line x1="20" y1="22" x2="20" y2="6" stroke="#f2d28b" strokeWidth="1.1" />
                <line x1="28" y1="22" x2="28" y2="12" stroke="#f2d28b" strokeWidth="1" />
                <path d="M12 11 Q17 15 12 20 Z" fill="#f4ead5" fillOpacity="0.55" />
                <path d="M20 7 Q26 13 20 20 Z" fill="#f4ead5" fillOpacity="0.65" />
                <path d="M28 13 Q32 16 28 20 Z" fill="#f4ead5" fillOpacity="0.5" />
              </g>

              {/* Watermarked sea serpent & Kraken tendrils in deep southern chart */}
              <g className="animate-serpent" stroke="#2dd4bf" strokeOpacity="0.42" strokeWidth="1.4">
                <path d="M40 770 Q 52 752 64 770 T 88 770 T 112 770" />
              </g>
              <g className="animate-tentacle" stroke="#d8aa5b" strokeOpacity="0.34" strokeWidth="2.4" strokeLinecap="round">
                <path d="M370 865 C 362 825, 388 800, 378 772 C 372 758, 356 762, 360 774" />
                <path d="M398 865 C 405 832, 422 815, 412 790" />
              </g>
            </svg>
          </motion.div>
        ) : (
          <motion.div
            key="clash"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0 bg-[#0b0d14]"
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(105deg, rgba(127, 29, 29, 0.42) 0%, rgba(17, 17, 27, 0.85) 50%, rgba(12, 74, 110, 0.44) 100%)",
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 12% 16%, rgba(239, 68, 68, 0.22), transparent 45%), radial-gradient(circle at 88% 16%, rgba(56, 189, 248, 0.22), transparent 45%)",
              }}
            />
            {EMBER_SEEDS.map((e, idx) => (
              <span
                key={idx}
                className="animate-ember absolute rounded-full bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.9)]"
                style={
                  {
                    left: e.left,
                    bottom: e.bottom,
                    width: `${e.size}px`,
                    height: `${e.size}px`,
                    "--dur": e.dur,
                    "--delay": e.delay,
                  } as React.CSSProperties
                }
              />
            ))}
            <svg
              className="absolute bottom-0 left-[-4%] h-64 w-[58%] opacity-35"
              viewBox="0 0 240 160"
              fill="none"
            >
              <path
                d="M-10 160 L58 68 L82 44 L96 48 L108 44 L138 82 L225 160 Z"
                fill="#1c0806"
              />
              <path
                d="M84 46 Q95 52 106 46"
                stroke="#fbbf24"
                strokeWidth="3"
                strokeLinecap="round"
                className="animate-caldera-pulse"
              />
              <path
                d="M91 50 C 84 74, 62 96, 48 134 C 42 146, 30 152, 22 160"
                stroke="#f97316"
                strokeWidth="2.8"
                strokeLinecap="round"
                className="animate-caldera-pulse"
              />
              <path
                d="M100 50 C 110 78, 128 98, 146 132 C 154 146, 166 152, 178 160"
                stroke="#fb923c"
                strokeWidth="2.2"
                strokeLinecap="round"
                className="animate-caldera-pulse"
              />
            </svg>
            <svg
              className="animate-wave-slow absolute right-[-8%] bottom-16 h-56 w-[68%] opacity-25"
              viewBox="0 0 400 140"
              fill="none"
            >
              <path
                d="M0 70 Q 50 35, 100 70 T 200 70 T 300 70 T 400 70 L 400 140 L 0 140 Z"
                fill="url(#oceanWaveGrad)"
              />
              <defs>
                <linearGradient id="oceanWaveGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
                </linearGradient>
              </defs>
            </svg>
            <svg
              className="animate-wave-crash absolute right-[-4%] bottom-4 h-48 w-[64%] opacity-30"
              viewBox="0 0 400 130"
              fill="none"
            >
              <path
                d="M110 130 C 155 96, 195 46, 240 42 C 218 62, 226 84, 266 80 C 310 76, 345 48, 405 56 L 405 130 Z"
                fill="url(#oceanWaveGrad)"
              />
              <path
                d="M240 42 C 216 58, 212 80, 238 86"
                stroke="#bae6fd"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </svg>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
