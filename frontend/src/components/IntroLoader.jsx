import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, ShieldCheck } from "lucide-react";
import Dither from "./landing/Dither";

const DURATION = 5000;

export default function IntroLoader({ onComplete }) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const started = performance.now();
    let frame;
    const tick = (now) => {
      const next = Math.min(100, ((now - started) / DURATION) * 100);
      setProgress(next);
      if (next >= 100) onComplete();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden bg-[#050a0e] text-[#f5f7ef]" role="status" aria-label="Loading Drishti OSM">
      <div className="absolute inset-0">
        <Dither waveColor={[0.91, 1, 0.23]} waveSpeed={0.16} waveFrequency={2.8}
          waveAmplitude={0.34} colorNum={4} pixelSize={2} mouseRadius={0.82} enableMouseInteraction />
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,10,14,.9)_0%,rgba(5,10,14,.45)_48%,rgba(5,10,14,.2)_100%)]" />
      <div className="absolute inset-0 app-grid opacity-60" />
      <div className="absolute inset-x-0 top-0 h-2 bg-accent" />

      <div className="relative z-10 h-full flex flex-col justify-between p-5 sm:p-8 lg:p-12">
        <header className="flex items-center justify-between gap-4">
          <div className="brutal-label text-accent inline-flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5" /> Evaluation integrity system</div>
          <button onClick={onComplete} className="min-h-11 inline-flex items-center gap-2 border-2 border-white/40 bg-black/40 px-4 text-xs font-bold uppercase tracking-wider hover:bg-white hover:text-black transition-colors">
            Skip intro <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </header>

        <div className="max-w-[1100px]">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.2em] text-accent"><Crosshair className="h-4 w-4" /> Cursor-reactive verification field</div>
          <h1 className="font-display uppercase text-[19vw] sm:text-[15vw] lg:text-[12rem] leading-[.72] mt-6 tracking-[-.08em]">Drishti</h1>
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2 mt-6">
            <span className="font-display uppercase text-4xl sm:text-6xl text-accent">OSM</span>
            <span className="font-mono uppercase tracking-[.18em] text-[10px] sm:text-xs text-white/70">Every mark · defensible</span>
          </div>
        </div>

        <footer>
          <div className="flex items-end justify-between gap-6 mb-3">
            <div>
              <div className="font-mono uppercase tracking-[.16em] text-[9px] text-white/60">Initialising accuracy safeguards</div>
              <div className="font-mono uppercase tracking-[.16em] text-[10px] text-accent mt-1">Capture / Blind read / Drift / Ledger</div>
            </div>
            <div className="font-display text-4xl sm:text-6xl metric-number">{Math.round(progress).toString().padStart(3, "0")}</div>
          </div>
          <div className="h-3 border-2 border-white/50 bg-black/50 p-[2px]">
            <div className="h-full bg-accent" style={{ transform: `scaleX(${progress / 100})`, transformOrigin: "left center" }} />
          </div>
        </footer>
      </div>
    </div>
  );
}