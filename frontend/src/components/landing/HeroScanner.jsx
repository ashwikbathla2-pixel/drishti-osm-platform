import { CheckCircle2, ScanLine } from "lucide-react";

const CORNERS = [
  "top-3 left-3 border-t border-l",
  "top-3 right-3 border-t border-r",
  "bottom-3 left-3 border-b border-l",
  "bottom-3 right-3 border-b border-r",
];

const lineWidth = (index) => `${55 + ((index * 37) % 42)}%`;

export function HeroScanner() {
  return (
    <div className="relative w-full max-w-md mx-auto" data-testid="hero-scanner">
      <div className="relative aspect-[3/4] rounded-2xl glass-strong overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_30px_80px_-30px_rgba(230,192,117,0.16)]">
        {/* corner registration ticks */}
        {CORNERS.map((pos) => (
          <div key={pos} className={`absolute h-3 w-3 border-accent/40 ${pos}`} aria-hidden="true" />
        ))}

        {/* booklet page */}
        <div className="absolute inset-5 rounded-xl bg-[#0c0b0a] border border-white/10 p-5 overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <span className="font-mono uppercase tracking-[0.2em] text-[9px] text-accent/70">CBSE · Answer Booklet</span>
            <span className="font-mono text-[9px] text-muted-foreground/70 metric-number">PG 07/24</span>
          </div>

          <div className="space-y-2.5">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="h-1.5 rounded-full bg-white/[0.06]" style={{ width: lineWidth(index) }} />
            ))}
          </div>

          {/* mapped evidence region */}
          <div className="mt-4 rounded-lg border border-dashed border-accent/35 bg-accent/[0.04] p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono uppercase tracking-[0.2em] text-[8px] text-accent/80">Q4 · Evidence region</span>
              <span className="h-1.5 w-1.5 rounded-full bg-verified animate-pulse-dot" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="h-1.5 rounded-full bg-accent/[0.14]" style={{ width: lineWidth(index + 5) }} />
              ))}
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-1.5 rounded-full bg-white/[0.06]" style={{ width: lineWidth(index + 8) }} />
            ))}
          </div>

          <div className="mt-5 flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-verified">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span className="font-mono uppercase tracking-[0.2em] text-[9px]">Sharpness OK</span>
            </span>
            <span className="font-mono uppercase tracking-[0.2em] text-[9px] text-muted-foreground/60 metric-number">Skew 0.2°</span>
          </div>
        </div>

        {/* scanning beam */}
        <div className="absolute left-5 right-5 h-16 pointer-events-none animate-beam-sweep" style={{ background: "linear-gradient(180deg, transparent, rgba(230,192,117,0.18) 50%, transparent)" }} aria-hidden="true" />
        <div className="absolute left-5 right-5 top-0 h-px bg-accent/60 shadow-[0_0_12px_rgba(230,192,117,0.5)] animate-beam-sweep" aria-hidden="true" />

        {/* readout bar */}
        <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-accent">
            <ScanLine className="h-3.5 w-3.5" />
            <span className="font-mono uppercase tracking-[0.2em] text-[9px]">Scanning</span>
            <span className="h-1 w-1 rounded-full bg-accent animate-pulse-dot" aria-hidden="true" />
          </div>
          <span className="font-mono text-[10px] text-muted-foreground metric-number">600 DPI · 2048 px</span>
        </div>
      </div>

      {/* floating telemetry chips */}
      <div className="absolute -left-4 bottom-24 glass rounded-xl px-3.5 py-2.5 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(230,192,117,0.08)] pointer-events-none" aria-hidden="true">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-verified animate-pulse-dot" />
          <span className="font-mono uppercase tracking-[0.18em] text-[9px] text-foreground/80">AnswerMap linked</span>
        </div>
      </div>
      <div className="absolute -right-4 top-16 glass rounded-xl px-3.5 py-2.5 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(230,192,117,0.08)] pointer-events-none" aria-hidden="true">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse-dot" />
          <span className="font-mono uppercase tracking-[0.18em] text-[9px] text-foreground/80 metric-number">ScriptDNA 24/24</span>
        </div>
      </div>
    </div>
  );
}

export default HeroScanner;
