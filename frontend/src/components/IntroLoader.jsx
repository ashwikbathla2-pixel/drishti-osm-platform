import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ShieldCheck } from "lucide-react";
import Dither from "./landing/Dither";

const DURATION = 5000;

const EASE = [0.16, 1, 0.3, 1];

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};
const rise = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

export default function IntroLoader({ onComplete }) {
  const [progress, setProgress] = useState(0);
  const doneRef = useRef(false);
  const timerRef = useRef(null);
  const reduce = useReducedMotion();

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (reduce) { finish(); return undefined; }
    const started = performance.now();
    let frame;
    const tick = (now) => {
      const next = Math.min(100, ((now - started) / DURATION) * 100);
      setProgress(next);
      if (next >= 100) timerRef.current = setTimeout(finish, 140);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); clearTimeout(timerRef.current); };
  }, [finish, reduce]);

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden bg-[#050508] text-foreground grain" role="status" aria-label="Loading Drishti OSM">
      <div className="absolute inset-0" aria-hidden="true">
        <Dither
          waveSpeed={0.035}
          waveFrequency={2.8}
          waveAmplitude={0.34}
          waveColor={[0.88, 0.69, 0.34]}
          colorNum={5}
          pixelSize={3}
          enableMouseInteraction={!reduce}
          mouseRadius={0.72}
        />
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(5,5,8,0.1),rgba(5,5,8,0.62)_58%,rgba(5,5,8,0.94)_100%)]" aria-hidden="true" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,5,8,0.42),transparent_32%,transparent_68%,rgba(5,5,8,0.78))]" aria-hidden="true" />
      <div className="absolute inset-0 app-grid opacity-35" aria-hidden="true" />

      {/* single scan pass, top to bottom */}
      {!reduce && (
        <motion.div
          className="absolute inset-x-0 top-0 scan-beam"
          initial={{ y: "-2vh", opacity: 0 }}
          animate={{ y: "102vh", opacity: [0, 1, 1, 0] }}
          transition={{ duration: 4.5, ease: [0.32, 0.72, 0, 1] }}
          aria-hidden="true"
        />
      )}

      <div className="relative z-10 flex h-full flex-col justify-between p-6 sm:p-10 lg:p-14">
        <header className="flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2 font-mono uppercase tracking-[0.25em] text-[10px] text-accent/80">
            <ShieldCheck className="h-3.5 w-3.5" /> Evaluation integrity system
          </div>
          <button onClick={finish} data-testid="intro-skip"
            className="pressable min-h-11 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.03] px-4 font-mono uppercase tracking-[0.18em] text-[10px] text-muted-foreground transition-all duration-200 ease-expo hover:border-accent/40 hover:text-foreground">
            Skip intro <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </header>

        <motion.div className="mx-auto w-full max-w-3xl text-center" variants={stagger} initial={reduce ? false : "hidden"} animate="show">
          <motion.div variants={rise} className="font-mono uppercase tracking-[0.3em] text-[10px] text-muted-foreground">
            Dual evidence protocol / Human authority
          </motion.div>
          <motion.h1 variants={rise} className="mt-5 font-display text-[clamp(4rem,14vw,9rem)] leading-[0.95] tracking-[-0.03em]">
            Drishti <span className="font-display-italic text-accent">OSM</span>
          </motion.h1>
          <motion.div variants={rise} className="mx-auto mt-7 max-w-xs">
            <div className="scan-beam" aria-hidden="true" />
          </motion.div>
          <motion.p variants={rise} className="mt-6 font-serif italic text-lg text-muted-foreground">
            Two independent reads. One accountable decision.
          </motion.p>
        </motion.div>

        <footer className="mx-auto w-full max-w-3xl">
          <div className="mb-3 flex items-end justify-between gap-6">
            <div className="font-mono uppercase tracking-[0.2em] text-[9px] text-muted-foreground">
              ScriptDNA / Checker / Verifier / Evaluator
            </div>
            <div className="font-display text-3xl sm:text-4xl metric-number text-accent">
              {Math.round(progress).toString().padStart(3, "0")}
            </div>
          </div>
          <div className="relative h-px w-full overflow-hidden bg-white/[0.07]" aria-hidden="true">
            <div
              className="absolute inset-y-0 left-0 w-full bg-gradient-to-r from-accent/40 via-accent to-accent shadow-[0_0_12px_rgba(230,192,117,0.5)]"
              style={{ transform: `scaleX(${progress / 100})`, transformOrigin: "left center" }}
            />
          </div>
        </footer>
      </div>
    </div>
  );
}
