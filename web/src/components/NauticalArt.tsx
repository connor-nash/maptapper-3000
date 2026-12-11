import { motion } from "motion/react";
import { ReactNode } from "react";

export function CoordinateDegreeStrip({ label = "39°44′N · 104°59′W" }: { label?: string }) {
  return (
    <div className="flex flex-col border-b border-[#d8aa5b]/25 bg-[#110c07]/95">
      <div className="map-scale-bar w-full" />
      <div className="flex items-center justify-between px-3 py-0.5 font-mono text-[9px] tracking-[0.18em] text-[#d8aa5b]/80 uppercase">
        <span>Chart 01 · MT</span>
        <span className="text-[#f2d28b]/70">◈</span>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function MarinersCompassRose({
  heading = 0,
  size = 36,
  className = "",
}: {
  heading?: number;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="40" cy="40" r="35" stroke="#d8aa5b" strokeOpacity="0.45" strokeWidth="1.2" />
      <circle
        cx="40"
        cy="40"
        r="30"
        stroke="#d8aa5b"
        strokeOpacity="0.3"
        strokeWidth="1"
        strokeDasharray="2 3"
      />
      <circle cx="40" cy="40" r="20" stroke="#34d399" strokeOpacity="0.25" strokeWidth="0.9" />
      {Array.from({ length: 16 }, (_, i) => {
        const angle = (i * 22.5 * Math.PI) / 180;
        const r1 = i % 4 === 0 ? 27 : 31;
        const r2 = 35;
        return (
          <line
            key={i}
            x1={40 + Math.sin(angle) * r1}
            y1={40 - Math.cos(angle) * r1}
            x2={40 + Math.sin(angle) * r2}
            y2={40 - Math.cos(angle) * r2}
            stroke="#d8aa5b"
            strokeOpacity={i % 4 === 0 ? "0.75" : "0.35"}
            strokeWidth={i % 4 === 0 ? "1.4" : "0.9"}
          />
        );
      })}
      <path
        d="M40 12 L44.5 35.5 L68 40 L44.5 44.5 L40 68 L35.5 44.5 L12 40 L35.5 35.5 Z"
        stroke="#d8aa5b"
        strokeOpacity="0.55"
        strokeWidth="1"
        fill="#d8aa5b"
        fillOpacity="0.1"
      />
      <motion.g
        style={{ transformOrigin: "40px 40px" }}
        animate={{ rotate: heading }}
        transition={{ type: "spring", stiffness: 120, damping: 14, mass: 0.9 }}
      >
        <polygon points="40,10 44,40 40,36 36,40" fill="#f2d28b" />
        <polygon points="40,70 44,40 40,44 36,40" fill="#b45309" fillOpacity="0.85" />
      </motion.g>
      <circle cx="40" cy="40" r="4" fill="#1c150d" stroke="#f2d28b" strokeWidth="1.4" />
      <circle cx="40" cy="40" r="1.5" fill="#34d399" />
    </svg>
  );
}

function CornerFlourish({ className }: { className: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      className={`pointer-events-none absolute text-[#d8aa5b]/65 ${className}`}
      aria-hidden="true"
    >
      <path d="M1 12 V2 H12" stroke="currentColor" strokeWidth="1.25" />
      <path d="M1 6 Q 5 5, 6 1" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.65" />
      <circle cx="3.2" cy="3.2" r="1" fill="currentColor" />
    </svg>
  );
}

export function CartoucheCard({
  children,
  variant = "vellum",
  scaleBar = false,
  className = "",
}: {
  children: ReactNode;
  variant?: "vellum" | "gold" | "kraken";
  scaleBar?: boolean;
  className?: string;
}) {
  const surfaceClass =
    variant === "gold"
      ? "vellum-gold-panel"
      : variant === "kraken"
        ? "kraken-panel"
        : "vellum-panel";

  return (
    <div className={`relative overflow-hidden rounded-2xl border ${surfaceClass} ${className}`}>
      {scaleBar && <div className="map-scale-bar w-full" />}
      <CornerFlourish className="top-1.5 left-1.5" />
      <CornerFlourish className="top-1.5 right-1.5 rotate-90" />
      <CornerFlourish className="bottom-1.5 left-1.5 -rotate-90" />
      <CornerFlourish className="right-1.5 bottom-1.5 rotate-180" />
      {children}
      {scaleBar && <div className="map-scale-bar w-full" />}
    </div>
  );
}

export function WaxSealRank({ rank, size = "md" }: { rank: number; size?: "sm" | "md" }) {
  const dim = size === "sm" ? 26 : 34;

  if (rank > 3) {
    return (
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#d8aa5b]/30 bg-[#1a130c] font-mono text-[11px] font-bold text-[#d8aa5b]">
        {rank}
      </span>
    );
  }

  const palette =
    rank === 1
      ? { outer: "#b45309", inner: "#f2d28b", rim: "#fef3c7", text: "#1c1206" }
      : rank === 2
        ? { outer: "#475569", inner: "#cbd5e1", rim: "#f8fafc", text: "#0f172a" }
        : { outer: "#7c2d12", inner: "#d97706", rim: "#fed7aa", text: "#1c0e06" };

  return (
    <svg
      width={dim}
      height={dim}
      viewBox="0 0 36 36"
      fill="none"
      className="shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]"
      aria-label={`Rank ${rank}`}
    >
      <path
        d="M18 2 L21.5 4.5 L25.8 3.6 L27.6 7.5 L31.8 8.8 L31.4 13.1 L34.4 16.3 L32 20 L33.5 24.1 L29.7 26.2 L29.1 30.5 L24.8 30.6 L22.2 34 L18 32.3 L13.8 34 L11.2 30.6 L6.9 30.5 L6.3 26.2 L2.5 24.1 L4 20 L1.6 16.3 L4.6 13.1 L4.2 8.8 L8.4 7.5 L10.2 3.6 L14.5 4.5 Z"
        fill={palette.outer}
        stroke={palette.rim}
        strokeOpacity="0.6"
        strokeWidth="0.9"
      />
      <circle cx="18" cy="18" r="10.5" fill={palette.inner} stroke={palette.outer} strokeWidth="1" />
      <circle
        cx="18"
        cy="18"
        r="8.2"
        stroke={palette.text}
        strokeOpacity="0.3"
        strokeDasharray="1.5 2"
        strokeWidth="0.7"
      />
      <text
        x="18"
        y="22"
        textAnchor="middle"
        fill={palette.text}
        fontSize="12"
        fontWeight="800"
        fontFamily="JetBrains Mono Variable, monospace"
      >
        {rank}
      </text>
    </svg>
  );
}

export function PodiumSeaRoute() {
  return (
    <svg
      viewBox="0 0 360 28"
      className="pointer-events-none mt-1 h-6 w-full overflow-visible"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M46 18 Q 112 2, 180 12 T 314 16"
        stroke="#d8aa5b"
        strokeOpacity="0.55"
        strokeWidth="1.6"
        strokeDasharray="5 5"
        className="animate-route-flow"
      />
      {[46, 180, 314].map((cx, i) => (
        <g key={cx} transform={`translate(${cx}, ${i === 1 ? 12 : i === 0 ? 18 : 16})`}>
          <path d="M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5" stroke="#f2d28b" strokeWidth="1.4" />
        </g>
      ))}
    </svg>
  );
}

export function SailingShipDivider({ label }: { label?: string }) {
  return (
    <div className="my-3.5 flex items-center gap-2 px-1">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#d8aa5b]/45 to-[#d8aa5b]/20" />
      <div className="flex items-center gap-2">
        <svg
          width="54"
          height="28"
          viewBox="0 0 64 34"
          fill="none"
          className="text-[#d8aa5b]"
          aria-hidden="true"
        >
          <g className="animate-ship-bob">
            <path
              d="M12 22 L48 22 L43 27 L17 27 Z"
              fill="#784c20"
              stroke="#f2d28b"
              strokeOpacity="0.8"
              strokeWidth="1"
            />
            <line x1="21" y1="22" x2="21" y2="8" stroke="#f2d28b" strokeWidth="1.1" />
            <line x1="30" y1="22" x2="30" y2="4" stroke="#f2d28b" strokeWidth="1.2" />
            <line x1="39" y1="22" x2="39" y2="9" stroke="#f2d28b" strokeWidth="1.1" />
            <path d="M21 9 Q26 14 21 20 Z" fill="#f4ead5" fillOpacity="0.88" />
            <path d="M30 5 Q36 12 30 20 Z" fill="#f4ead5" fillOpacity="0.94" />
            <path d="M39 10 Q44 15 39 20 Z" fill="#f4ead5" fillOpacity="0.84" />
            <path d="M30 5 L35 6.5 L30 8" fill="#ef4444" fillOpacity="0.85" />
          </g>
          <path
            d="M4 28 Q 12 25, 20 28 T 36 28 T 52 28 T 62 28"
            stroke="#2dd4bf"
            strokeOpacity="0.55"
            strokeWidth="1.2"
          />
          <path
            d="M49 27 Q52 22 55 27 Q58 24 60 27"
            stroke="#34d399"
            strokeOpacity="0.65"
            strokeWidth="1.2"
            className="animate-serpent"
          />
        </svg>
        {label && (
          <span className="font-display text-[10px] font-bold tracking-[0.2em] text-[#d8aa5b]/85 uppercase">
            {label}
          </span>
        )}
      </div>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#d8aa5b]/45 to-[#d8aa5b]/20" />
    </div>
  );
}

export function KrakenTentacles({
  variant = "corner",
  className = "",
}: {
  variant?: "corner" | "banner";
  className?: string;
}) {
  if (variant === "banner") {
    return (
      <div
        className={`relative overflow-hidden rounded-t-2xl border-b border-rose-400/25 bg-gradient-to-b from-[#2b1017]/95 via-[#1d0d13]/95 to-[#160b0f]/95 px-4 pt-3 pb-2.5 ${className}`}
      >
        <svg
          viewBox="0 0 360 76"
          className="h-14 w-full"
          fill="none"
          aria-hidden="true"
        >
          <g className="animate-tentacle">
            <path
              d="M52 72 C 44 48, 34 32, 46 18 C 54 9, 64 14, 59 24 C 55 31, 47 26, 51 20"
              stroke="#fb7185"
              strokeOpacity="0.7"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M94 72 C 88 52, 74 42, 78 24 C 81 12, 92 12, 92 22 C 92 28, 84 28, 86 22"
              stroke="#f43f5e"
              strokeOpacity="0.58"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </g>
          <g className="animate-tentacle-alt">
            <path
              d="M308 72 C 316 48, 326 32, 314 18 C 306 9, 296 14, 301 24 C 305 31, 313 26, 309 20"
              stroke="#fb7185"
              strokeOpacity="0.7"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M266 72 C 272 52, 286 42, 282 24 C 279 12, 268 12, 268 22 C 268 28, 276 28, 274 22"
              stroke="#f43f5e"
              strokeOpacity="0.58"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </g>
          <path
            d="M156 68 Q 180 28 204 68 Z"
            fill="#881337"
            fillOpacity="0.55"
            stroke="#fda4af"
            strokeOpacity="0.65"
            strokeWidth="1.5"
          />
          <circle cx="171" cy="54" r="2.2" fill="#fde047" fillOpacity="0.9" />
          <circle cx="189" cy="54" r="2.2" fill="#fde047" fillOpacity="0.9" />
          <path
            d="M12 68 Q 48 59, 84 68 T 156 68 T 228 68 T 300 68 T 350 68"
            stroke="#fb7185"
            strokeOpacity="0.45"
            strokeWidth="1.6"
          />
        </svg>
        <div className="-mt-1 text-center font-display text-[10px] font-bold tracking-[0.22em] text-rose-200/85 uppercase">
          ☠ Here Be Krakens · Uncharted Depths
        </div>
      </div>
    );
  }

  return (
    <svg
      width="74"
      height="58"
      viewBox="0 0 74 58"
      fill="none"
      className={`pointer-events-none opacity-60 ${className}`}
      aria-hidden="true"
    >
      <g className="animate-tentacle">
        <path
          d="M54 58 C 52 38, 66 26, 60 12 C 56 4, 46 6, 48 14 C 50 20, 56 18, 55 13"
          stroke="#fb7185"
          strokeOpacity="0.72"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </g>
      <g className="animate-tentacle-alt">
        <path
          d="M36 58 C 33 44, 20 36, 23 22 C 25 14, 34 15, 33 22 C 32 27, 27 25, 29 21"
          stroke="#f43f5e"
          strokeOpacity="0.6"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M66 58 C 68 46, 72 39, 69 29"
          stroke="#fda4af"
          strokeOpacity="0.5"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </g>
      <circle cx="56" cy="34" r="1.2" fill="#fecdd3" fillOpacity="0.65" />
      <circle cx="59" cy="25" r="1.1" fill="#fecdd3" fillOpacity="0.65" />
      <circle cx="26" cy="38" r="1.1" fill="#fecdd3" fillOpacity="0.55" />
    </svg>
  );
}
