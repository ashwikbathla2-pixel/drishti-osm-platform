import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion, animate, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowLeft, ArrowUpRight, Brain, Gauge, Inbox } from "lucide-react";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import { Skeleton } from "../components/ui/skeleton";
import { fetchGeneration, fetchGenerations } from "../lib/api";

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

function Stat({ icon: Icon, label, value, tone }) {
  const color = tone === "bad" ? "text-rejected" : "text-verified";
  return (
    <div className="relative overflow-hidden rounded-2xl glass p-5 transition-shadow duration-300 hover:shadow-elev-2">
      <div className="glow-champagne absolute inset-0 opacity-70" aria-hidden="true" />
      <div className="relative">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Icon className="h-4 w-4" aria-hidden="true" />
          <span className="font-mono uppercase tracking-[0.2em] text-[10px]">{label}</span>
        </div>
        <div className={`mt-3 font-display text-[clamp(2.25rem,4vw,2.75rem)] leading-none tracking-[-0.015em] ${color}`}>
          <CountUp value={value} suffix="%" />
        </div>
      </div>
    </div>
  );
}

const itemVariant = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

export default function Evaluations() {
  const reduced = useReducedMotion();
  const [params] = useSearchParams();
  const [gen, setGen] = useState(null);
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const id = params.get("gen");
    if (id) {
      fetchGeneration(id)
        .then(setGen)
        .catch(() => fetchGenerations().then(setList).catch(() => {}))
        .finally(() => setLoading(false));
    } else {
      fetchGenerations().then(setList).catch(() => {}).finally(() => setLoading(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openGeneration = (id) => {
    setLoading(true);
    fetchGeneration(id).then(setGen).catch(() => {}).finally(() => setLoading(false));
  };

  const backToIndex = () => {
    setGen(null);
    if (!list.length) {
      setLoading(true);
      fetchGenerations().then(setList).catch(() => {}).finally(() => setLoading(false));
    }
  };

  const rowRise = (index) => (
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 6 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.35, ease: EASE, delay: Math.min(index * 0.035, 0.3) },
        }
  );

  return (
    <div className="space-y-10">
      <PageHeader stage="Evaluation Detail" title="Reasoning & Verification"
        description="Per-answer accuracy, reasoning completeness, hallucination risk and the reasoning trace."
        right={gen ? (
          <button
            type="button"
            onClick={backToIndex}
            data-testid="back-to-index"
            className="pressable min-h-11 inline-flex items-center gap-2 rounded-full glass px-5 py-2.5 font-mono uppercase tracking-[0.15em] text-[10px] transition-all duration-200 ease-expo hover:bg-white/5 hover:border-accent/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> All evaluations
          </button>
        ) : undefined} />
      <ScanBeam />

      {loading && (
        <div className="space-y-6" data-testid="evaluations-loading" aria-busy="true" aria-label="Loading evaluations">
          <div className="rounded-2xl glass p-6">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-4 h-7 w-2/3" />
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((index) => (
              <div key={index} className="rounded-2xl glass p-5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="mt-4 h-10 w-20" />
              </div>
            ))}
          </div>
          <div className="rounded-2xl glass-strong p-6">
            <Skeleton className="h-3 w-32" />
            <div className="mt-5 space-y-4">
              {[0, 1, 2].map((index) => (
                <div key={index} className="flex gap-3.5">
                  <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
                  <Skeleton className="mt-1 h-4 w-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {!loading && gen && (
        <motion.div
          className="space-y-6"
          initial={reduced ? false : "hidden"}
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}
        >
          <motion.div variants={itemVariant} className="rounded-2xl glass p-6 sm:p-7">
            <div className="font-mono uppercase tracking-[0.2em] text-[10px] text-accent/80">{gen.subject}</div>
            <h3 className="mt-3 font-display text-[clamp(1.5rem,2.6vw,2rem)] leading-snug tracking-[-0.015em]">{gen.prompt}</h3>
          </motion.div>

          <motion.div variants={itemVariant} className="grid sm:grid-cols-3 gap-4">
            <Stat icon={Gauge} label="Accuracy" value={gen.accuracy} />
            <Stat icon={Brain} label="Reasoning" value={gen.reasoning} />
            <Stat icon={AlertTriangle} label="Hallucination Risk" value={gen.hallucination} tone="bad" />
          </motion.div>

          <motion.div variants={itemVariant} className="rounded-2xl glass-strong p-6 sm:p-7">
            <div className="mb-5 font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">Reasoning Trace</div>
            <ol className="space-y-4">
              {(gen.reasoning_trace || []).map((step, index, steps) => (
                <li key={index} className="relative flex gap-3.5">
                  {index < steps.length - 1 && (
                    <span className="absolute left-[13px] top-8 -bottom-4 w-px bg-white/[0.06]" aria-hidden="true" />
                  )}
                  <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-accent/25 bg-accent/10 font-mono text-[10px] text-accent">{index + 1}</span>
                  <p className="pt-1 font-sans text-sm leading-relaxed text-foreground/90">{step}</p>
                </li>
              ))}
              {(gen.reasoning_trace || []).length === 0 && (
                <li className="font-display-italic text-sm text-muted-foreground">No reasoning trace was recorded for this generation.</li>
              )}
            </ol>
          </motion.div>
        </motion.div>
      )}

      {!loading && !gen && (
        <div className="rounded-2xl glass overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="border-b border-white/[0.06] bg-white/[0.015]">
                  {[
                    ["Prompt", "text-left"],
                    ["Subject", "text-left"],
                    ["Accuracy", "text-right"],
                    ["Hallucination", "text-right"],
                    ["", "text-right"],
                  ].map(([heading, align], index) => (
                    <th key={heading || `actions-${index}`} scope="col" className={`${align} font-mono font-normal uppercase tracking-[0.2em] text-[10px] text-muted-foreground px-5 py-3.5`}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-16">
                      <div className="mx-auto max-w-sm text-center">
                        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-accent/15 bg-accent/[0.06] text-accent">
                          <Inbox className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <p className="mt-4 font-display-italic text-xl text-foreground">No evaluations on record yet.</p>
                        <p className="mt-2 font-mono uppercase tracking-[0.16em] text-[9px] leading-relaxed text-muted-foreground">
                          Generate an answer from the <span className="text-accent">Operations Home</span> to begin
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
                {list.map((generation, index) => (
                  <motion.tr
                    key={generation.id}
                    {...rowRise(index)}
                    className="border-b border-white/[0.04] last:border-0 transition-colors duration-200 hover:bg-white/[0.04]"
                    data-testid={`eval-row-${generation.id}`}
                  >
                    <td className="max-w-[320px] px-5 py-4 font-sans text-sm"><span className="line-clamp-1">{generation.prompt}</span></td>
                    <td className="px-5 py-4 font-sans text-sm text-muted-foreground">{generation.subject}</td>
                    <td className="metric-number px-5 py-4 text-right font-mono text-sm tabular-nums text-verified">{generation.accuracy}%</td>
                    <td className="metric-number px-5 py-4 text-right font-mono text-sm tabular-nums text-rejected">{generation.hallucination}%</td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => openGeneration(generation.id)}
                        data-testid={`open-gen-${generation.id}`}
                        aria-label={`Open evaluation detail for ${generation.prompt}`}
                        className="pressable inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-1.5 font-mono uppercase tracking-[0.14em] text-[9px] text-muted-foreground transition-all duration-200 ease-expo hover:border-accent/30 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        Detail <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
