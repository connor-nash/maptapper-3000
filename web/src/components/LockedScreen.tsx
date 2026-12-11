import { Compass, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { setAccessKey } from "../auth";
import { CartoucheCard, MarinersCompassRose } from "./NauticalArt";

export function LockedScreen({ onRetry }: { onRetry: () => void }) {
  const [showInput, setShowInput] = useState(false);
  const [passcode, setPasscode] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setAccessKey(passcode.trim());
    onRetry();
  };

  return (
    <div className="relative z-10 mx-auto flex min-h-[100dvh] max-w-md flex-col items-center justify-center px-6 py-12 text-center">
      <CartoucheCard variant="gold" scaleBar className="w-full p-7">
        <div className="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center">
          <MarinersCompassRose heading={25} size={64} />
          <LockKeyhole className="absolute h-5 w-5 text-[#f2d28b] drop-shadow" />
        </div>
        <h1 className="font-display text-xl font-bold tracking-wider text-[#f4ead5]">
          MapTapper 3000
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#d9cdb7]">
          This scoreboard is sealed to your Discord server. Tap any{" "}
          <span className="font-semibold text-emerald-300">Open Full Recap</span> or{" "}
          <span className="font-semibold text-emerald-300">/leaderboard</span> button in Discord to
          unlock automatically.
        </p>

        <div className="mt-6 border-t border-[#d8aa5b]/20 pt-4">
          {!showInput ? (
            <button
              type="button"
              onClick={() => setShowInput(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#f2d28b]/90 underline decoration-[#d8aa5b]/45 underline-offset-4 hover:text-[#f2d28b]"
            >
              <Compass className="h-3.5 w-3.5" />
              Have an invite passcode?
            </button>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Paste passcode from Discord link..."
                className="w-full rounded-lg border border-[#d8aa5b]/30 bg-black/45 px-3 py-2 text-sm text-[#f4ead5] placeholder:text-slate-500 focus:border-[#f2d28b]/60 focus:outline-none"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-gradient-to-r from-[#d8aa5b] to-emerald-400 px-4 py-2 text-sm font-bold text-[#140f0a] transition active:scale-[0.99]"
              >
                Unlock Scoreboard
              </button>
            </form>
          )}
        </div>
      </CartoucheCard>
    </div>
  );
}
