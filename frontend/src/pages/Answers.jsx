import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { motion, animate, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowUpRight, BookOpen, Sparkles } from "lucide-react";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import { Skeleton } from "../components/ui/skeleton";
import { generateAnswer, fetchGeneration } from "../lib/api";

const EASE = [0.16, 1, 0.3, 1];

/* Animated count-up numeral — renders the final value instantly when the
   viewer prefers reduced motion. */
function CountUp({ value, duration = 0.9, suffix = "", className = "" }) {
  const reduced = useReducedMotion();
  const target = Math.max(0, Math.round(Number(value) || 0));
  const [display, setDisplay] = useState(reduced ? target : 0);

  useEffect(() => {
    if (reduced) {
      setDisplay(target);
      return undefined;
    }
    const controls = animate(0, target, {
      duration,
      ease: EASE,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [target, reduced, duration]);

  return <span className={`metric-number tabular-nums ${className}`}>{display}{suffix}</span>;
}

function ScoreBar({ label, value, tone }) {
  const reduced = useReducedMotion();
  const color = tone === "bad" ? "bg-rejected" : tone === "warn" ? "bg-flagged" : "bg-verified";
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div>
      <div className="flex items-center justify-between font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">
        <span>{label}</span>
        <CountUp value={pct} suffix="%" className="text-foreground" />
      </div>
      <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
        <motion.div
          className={`h-full rounded-full ${color}`}
          {...(reduced
            ? { style: { width: `${pct}%` } }
            : {
                initial: { width: 0 },
                animate: { width: `${pct}%` },
                transition: { duration: 0.9, ease: EASE, delay: 0.15 },
              })}
        />
      </div>
    </div>
  );
}

const itemVariant = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

export default function Answers() {
  const reduced = useReducedMotion();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [gen, setGen] = useState(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const genId = params.get("gen");
    const prompt = params.get("prompt");
    const subject = params.get("subject") || "Business Studies";
    if (genId) {
      setLoading(true);
      fetchGeneration(genId).then(setGen).catch(() => setFailed(true)).finally(() => setLoading(false));
    } else if (prompt) {
      setLoading(true);
      generateAnswer(prompt, subject).then(setGen).catch(() => setFailed(true)).finally(() => setLoading(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-10">
      <PageHeader stage="Answer Workspace" title="Grounded Answer"
        description="Structured answer generated under rubric constraints, with inline grounding sources." />
      <ScanBeam />

      {loading && (
        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]" data-testid="answer-loading" aria-busy="true" aria-label="Generating and evaluating">
          <div className="rounded-2xl glass p-6 sm:p-7">
            <p className="flex items-center gap-2 font-mono uppercase tracking-[0.2em] text-[10px] text-accent/80">
              <span className="h-[5px] w-[5px] rounded-full bg-accent animate-pulse-dot" aria-hidden="true" />
              Generating &amp; evaluating…
            </p>
            <Skeleton className="mt-4 h-8 w-3/4" />
            <div className="hairline my-5" aria-hidden="true" />
            <div className="space-y-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-[92%]" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-[84%]" />
              <Skeleton className="h-4 w-[60%]" />
            </div>
            <Skeleton className="mt-8 h-3 w-36" />
            <div className="mt-3 flex flex-wrap gap-2">
              <Skeleton className="h-7 w-24 rounded-full" />
              <Skeleton className="h-7 w-28 rounded-full" />
              <Skeleton className="h-7 w-20 rounded-full" />
            </div>
          </div>
          <div className="space-y-4">
            <div className="rounded-2xl glass-strong p-6 space-y-5">
              <Skeleton className="h-3 w-24" />
              {[0, 1, 2].map((index) => (
                <div key={index}>
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-2.5 w-28" />
                    <Skeleton className="h-2.5 w-10" />
                  </div>
                  <Skeleton className="mt-2 h-[3px] w-full rounded-full" />
                </div>
              ))}
            </div>
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        </div>
      )}

      {!loading && failed && !gen && (
        <div className="rounded-2xl border border-rejected/20 bg-rejected/[0.04] px-8 py-14 text-center" role="alert" data-testid="answer-error">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-rejected/20 bg-rejected/10 text-rejected">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-5 font-display-italic text-2xl text-foreground">The answer could not be retrieved.</p>
          <p className="mt-2 font-mono uppercase tracking-[0.18em] text-[10px] text-muted-foreground">Try again from the Operations Home</p>
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            data-testid="answer-error-cta"
            className="pressable mt-6 min-h-11 rounded-full border border-white/[0.08] bg-white/[0.03] px-6 py-2.5 font-mono uppercase tracking-[0.15em] text-[10px] transition-all duration-200 ease-expo hover:border-accent/30 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            Open Operations Home
          </button>
        </div>
      )}

      {!loading && !failed && !gen && (
        <div className="relative overflow-hidden rounded-2xl glass px-8 py-16 text-center" data-testid="answer-empty">
          <div className="glow-champagne absolute inset-0" aria-hidden="true" />
          <div className="relative">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-accent/20 bg-accent/10 text-accent">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-5 font-display-italic text-2xl text-foreground">Nothing under the lens yet.</p>
            <p className="mt-2 font-mono uppercase tracking-[0.18em] text-[10px] text-muted-foreground">Ask a question from the Operations Home</p>
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              data-testid="answer-empty-cta"
              className="pressable mt-6 min-h-11 rounded-full bg-accent px-6 py-2.5 font-mono uppercase tracking-[0.15em] text-[10px] text-[#050505] transition-all duration-200 ease-expo hover:bg-white hover:shadow-glow-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Open Operations Home
            </button>
          </div>
        </div>
      )}

      {!loading && gen && (
        <motion.div
          className="grid gap-6 lg:grid-cols-[1.5fr_1fr]"
          initial={reduced ? false : "hidden"}
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}
        >
          <motion.div variants={itemVariant} className="rounded-2xl glass p-6 sm:p-7">
            <div className="font-mono uppercase tracking-[0.2em] text-[10px] text-accent/80">Prompt · {gen.subject}</div>
            <h3 className="mt-3 font-display text-[clamp(1.5rem,2.6vw,2rem)] leading-snug tracking-[-0.015em]">{gen.prompt}</h3>
            <div className="hairline my-6" aria-hidden="true" />
            <p className="font-sans text-base text-foreground/90 leading-relaxed whitespace-pre-line" data-testid="answer-body">{gen.answer}</p>
            <div className="mt-8">
              <div className="mb-2.5 flex items-center gap-2 font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> Grounding sources
              </div>
              <div className="flex flex-wrap gap-2">
                {(gen.sources || []).map((source) => (
                  <span
                    key={source}
                    className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 font-mono uppercase tracking-[0.15em] text-[9px] text-muted-foreground transition-colors duration-200 hover:border-accent/30 hover:text-foreground"
                  >
                    {source}
                  </span>
                ))}
              </div>
            </div>
          </motion.div>

          <motion.div variants={itemVariant} className="space-y-4">
            <div className="rounded-2xl glass-strong p-6 space-y-5" data-testid="answer-scores">
              <div className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">Evaluation</div>
              <ScoreBar label="Accuracy" value={gen.accuracy} tone="good" />
              <ScoreBar label="Reasoning Completeness" value={gen.reasoning} tone="good" />
              <ScoreBar label="Hallucination Risk" value={gen.hallucination} tone="bad" />
            </div>
            <button
              type="button"
              onClick={() => navigate(`/dashboard/evaluations?gen=${gen.id}`)}
              data-testid="open-evaluation"
              className="pressable min-h-11 w-full flex items-center justify-center gap-2 rounded-xl bg-accent text-[#050505] py-3 font-mono uppercase tracking-[0.15em] text-[10px] transition-all duration-200 ease-expo hover:bg-white hover:shadow-glow-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Open Evaluation Detail <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}
