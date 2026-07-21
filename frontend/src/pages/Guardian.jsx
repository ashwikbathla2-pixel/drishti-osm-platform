import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, ArrowRight, CheckCircle2, Clock3, Gauge,
  Loader2, PauseCircle, PlayCircle, RefreshCw, RotateCcw, ShieldCheck,
  Sparkles, Target, TimerReset, UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import StatusPill from "../components/StatusPill";
import { fetchBackread, startMarkerSession, submitMarkerSeed } from "../lib/api";

function Metric({ icon: Icon, label, value, detail, tone = "text-foreground" }) {
  return (
    <div className="glass rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">{label}</span>
        <Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
      </div>
      <div className={`metric-number mt-3 font-display text-3xl ${tone}`}>{value}</div>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{detail}</p>
    </div>
  );
}

function normaliseSession(data) {
  return {
    ...data,
    session_id: data.session_id || data.id || "marker-session",
    status: data.status || "active",
    calibrated: data.calibrated ?? data.calibration_status === "passed",
    calibration_score: Number(data.calibration_score ?? 0),
    seed_accuracy: Number(data.seed_accuracy ?? data.seed_agreement ?? 0),
    marked_count: Number(data.marked_count ?? data.scripts_marked ?? 0),
    pace_seconds: Number(data.pace_seconds ?? data.average_seconds ?? 0),
    duration_minutes: Number(data.duration_minutes ?? data.session_minutes ?? 0),
    drift_sigma: Number(data.drift_sigma ?? data.drift ?? 0),
    checkpoints: data.checkpoints || data.seed_results || [],
  };
}

export default function Guardian() {
  const [session, setSession] = useState(null);
  const [backread, setBackread] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const begin = useCallback(async (resume = false) => {
    setLoading(true);
    setError("");
    try {
      const data = await startMarkerSession({
        evaluator: "Arun Sharma",
        subject: "Business Studies",
        ...(resume && session ? { resume_session_id: session.session_id } : {}),
      });
      setSession(normaliseSession(data));
      setBackread([]);
      if (resume) toast.success("Calibration restored. Allocation resumed.");
    } catch (requestError) {
      setError("Evaluator session could not be started. Check the service and retry.");
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.session_id]);

  useEffect(() => { begin(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const runCheckpoint = async (failed) => {
    if (!session) return;
    const action = failed ? "fail" : "pass";
    setBusy(action);
    try {
      const next = normaliseSession(await submitMarkerSeed(session.session_id, {
        seed_id: `SEED-${String((session.checkpoints?.length || 0) + 4).padStart(2, "0")}`,
        result: action,
        simulate_failure: failed,
      }));
      setSession(next);
      if (next.status === "paused" || failed) {
        const items = await fetchBackread(session.session_id);
        setBackread(items);
        toast.warning("Allocation paused. Targeted back-reading queue created.");
      } else {
        toast.success("Checkpoint passed within tolerance.");
      }
    } catch (requestError) {
      toast.error("Checkpoint was not recorded. Try again.");
    } finally {
      setBusy("");
    }
  };

  const driftTone = !session ? "text-muted-foreground" : session.drift_sigma >= 1.5 ? "text-rejected" : session.drift_sigma >= 1 ? "text-flagged" : "text-verified";
  const sessionPaused = session?.status === "paused";
  const calibrationSamples = useMemo(() => [
    { id: "CAL-01", skill: "1-mark recall", score: 100 },
    { id: "CAL-02", skill: "4-mark application", score: 94 },
    { id: "CAL-03", skill: "6-mark case study", score: session?.calibration_score || 96 },
  ], [session?.calibration_score]);

  return (
    <div className="space-y-6" data-testid="evaluator-guardian">
      <PageHeader
        stage="Evaluator Guardian"
        title="Calibration, Drift & Back-Reading"
        description="Protect consistency without profiling people. MarkerGuard watches agreement, pace and session patterns, then asks a human lead to intervene."
        right={(
          <button onClick={() => begin(sessionPaused)} disabled={loading}
            className="glass inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-mono text-[10px] uppercase tracking-[0.15em] transition-colors hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> {sessionPaused ? "Recalibrate" : "Restart session"}
          </button>
        )}
      />
      <ScanBeam />

      {error && (
        <div className="flex flex-col gap-3 border border-rejected/30 bg-rejected/10 p-4 sm:flex-row sm:items-center sm:justify-between" role="alert">
          <span className="text-sm text-rejected">{error}</span>
          <button onClick={() => begin()} className="min-h-11 border border-rejected/40 px-4 text-sm font-semibold text-rejected">Retry</button>
        </div>
      )}

      {loading && !session ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Loading evaluator session">
          {[0, 1, 2, 3].map((item) => <div key={item} className="glass h-32 animate-pulse rounded-2xl" />)}
        </div>
      ) : session && (
        <>
          <section className={`border-l-4 p-4 sm:p-5 ${sessionPaused ? "border-rejected bg-rejected/[0.08]" : "border-verified bg-verified/[0.07]"}`} aria-live="polite">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                {sessionPaused ? <PauseCircle className="mt-0.5 h-5 w-5 shrink-0 text-rejected" aria-hidden="true" /> : <PlayCircle className="mt-0.5 h-5 w-5 shrink-0 text-verified" aria-hidden="true" />}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-2xl">{sessionPaused ? "Allocation paused" : "Evaluator allocation active"}</h2>
                    <StatusPill status={sessionPaused ? "rejected" : "verified"} label={sessionPaused ? "Human review required" : "Within baseline"} />
                  </div>
                  <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">{session.wellbeing_note || "Session evidence is being monitored against the evaluator calibration baseline."}</p>
                </div>
              </div>
              <div className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{session.session_id}</div>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Evaluator session metrics">
            <Metric icon={Target} label="Seed agreement" value={`${session.seed_accuracy}%`} detail={`${session.consecutive_seed_failures || 0} consecutive failures`} tone={session.seed_accuracy < 90 ? "text-rejected" : "text-verified"} />
            <Metric icon={Gauge} label="Drift index" value={`${session.drift_sigma.toFixed(1)}σ`} detail="Against personal calibration baseline" tone={driftTone} />
            <Metric icon={Clock3} label="Median pace" value={`${session.pace_seconds}s`} detail={`Baseline ${session.baseline_pace_seconds || 49}s per response`} />
            <Metric icon={UserCheck} label="Marked this session" value={session.marked_count} detail={`${session.duration_minutes} minutes active`} />
          </section>

          <section className="grid gap-5 xl:grid-cols-[0.82fr_1.18fr]">
            <div className="space-y-5">
              <article className="glass rounded-2xl p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-xl">Entry calibration</h2></div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Gold-standard responses must be passed before live scripts unlock.</p>
                  </div>
                  <StatusPill status={session.calibrated ? "verified" : "flagged"} label={session.calibrated ? "Passed" : "Required"} />
                </div>
                <div className="mt-4 space-y-2">
                  {calibrationSamples.map((sample) => (
                    <div key={sample.id} className="flex min-h-12 items-center justify-between gap-4 border border-white/[0.07] bg-white/[0.02] px-3 py-2">
                      <div className="flex items-center gap-3">
                        <CheckCircle2 className="h-4 w-4 text-verified" aria-hidden="true" />
                        <div><div className="font-mono text-[10px] text-foreground">{sample.id}</div><div className="text-xs text-muted-foreground">{sample.skill}</div></div>
                      </div>
                      <span className="metric-number font-mono text-xs text-verified">{sample.score}%</span>
                    </div>
                  ))}
                </div>
              </article>

              <article className="glass rounded-2xl p-5">
                <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-xl">Adaptive checkpoint</h2></div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Hidden seeds are selected by question risk and current uncertainty. They are never shown as tests to the evaluator.</p>
                {session._demo && (
                  <div className="mt-4 border-l-2 border-[var(--accent)] bg-white/[0.025] p-3">
                    <div className="font-mono text-[9px] uppercase tracking-[0.15em] text-[color:var(--accent)]">Demo control</div>
                    <p className="mt-1 text-xs text-muted-foreground">Choose the next checkpoint outcome to demonstrate both safe flow and drift containment.</p>
                  </div>
                )}
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <button onClick={() => runCheckpoint(false)} disabled={!!busy || sessionPaused}
                    className="min-h-12 border border-verified/35 bg-verified/10 px-3 text-xs font-semibold text-verified transition-colors hover:bg-verified/20 disabled:cursor-not-allowed disabled:opacity-45">
                    {busy === "pass" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-label="Recording checkpoint" /> : "Record within tolerance"}
                  </button>
                  <button onClick={() => runCheckpoint(true)} disabled={!!busy || sessionPaused}
                    className="min-h-12 bg-[var(--accent)] px-3 text-xs font-semibold text-background transition-colors hover:bg-foreground disabled:cursor-not-allowed disabled:opacity-45">
                    {busy === "fail" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-label="Recording checkpoint" /> : <span className="inline-flex items-center gap-2">Demonstrate drift <ArrowRight className="h-4 w-4" aria-hidden="true" /></span>}
                  </button>
                </div>
              </article>
            </div>

            <div className="space-y-5">
              <article className="glass-strong rounded-2xl p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2"><Activity className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-2xl">Agreement timeline</h2></div>
                    <p className="mt-1 text-xs text-muted-foreground">Seed residual is the distance from the approved gold mark.</p>
                  </div>
                  <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Tolerance ±1 mark</div>
                </div>
                <ol className="mt-5 space-y-3">
                  {(session.checkpoints || []).map((checkpoint, index) => {
                    const passed = checkpoint.result === "pass" || checkpoint.status === "passed";
                    return (
                      <li key={checkpoint.id || index} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 border border-white/[0.07] bg-black/10 p-3">
                        <span className={`grid h-8 w-8 place-items-center border ${passed ? "border-verified/30 bg-verified/10 text-verified" : "border-rejected/30 bg-rejected/10 text-rejected"}`}>
                          {passed ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <AlertTriangle className="h-4 w-4" aria-hidden="true" />}
                        </span>
                        <div><div className="font-mono text-[10px]">{checkpoint.id || `SEED-${index + 1}`}</div><div className="mt-0.5 text-xs text-muted-foreground">{checkpoint.label || (passed ? "Within tolerance" : "Outside tolerance")}</div></div>
                        <div className="text-right"><div className={`font-mono text-xs ${passed ? "text-verified" : "text-rejected"}`}>{passed ? "PASS" : "FAIL"}</div><div className="mt-0.5 font-mono text-[9px] text-muted-foreground">Δ {checkpoint.residual ?? 0}</div></div>
                      </li>
                    );
                  })}
                </ol>
                {!sessionPaused && (
                  <div className="mt-4 flex items-center gap-3 border border-white/[0.07] bg-white/[0.02] p-3 text-xs text-muted-foreground">
                    <TimerReset className="h-4 w-4 shrink-0 text-[color:var(--accent)]" aria-hidden="true" /> Next adaptive seed in approximately {session.next_checkpoint_in || 4} live responses.
                  </div>
                )}
              </article>

              {sessionPaused && (
                <article className="border border-rejected/30 bg-rejected/[0.06] p-5 sm:p-6" aria-live="polite">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-rejected"><RotateCcw className="h-4 w-4" aria-hidden="true" /><h2 className="font-display text-2xl">Targeted back-reading</h2></div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Only decisions after the last passed seed are reopened. Previous marks stay hidden from the blind reviewer.</p>
                    </div>
                    <StatusPill status="rejected" label={`${backread.length} held`} />
                  </div>
                  <div className="mt-4 space-y-2">
                    {backread.map((item) => (
                      <div key={item.backread_id || item.id} className="flex flex-col gap-3 border border-white/[0.08] bg-black/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div><div className="font-mono text-xs">{item.bundle_id}</div><div className="mt-1 text-xs text-muted-foreground">{item.question} · {item.reason}</div></div>
                        <span className="font-mono text-[9px] uppercase tracking-[0.13em] text-rejected">Blind review · #{item.sequence}</span>
                      </div>
                    ))}
                  </div>
                  <button onClick={() => begin(true)} disabled={loading}
                    className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 bg-[var(--accent)] px-4 text-xs font-semibold text-background transition-colors hover:bg-foreground disabled:opacity-50">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />} Recalibrate and resume allocation
                  </button>
                </article>
              )}
            </div>
          </section>

          <footer className="flex items-start gap-3 border-t border-white/[0.08] pt-4 text-xs leading-relaxed text-muted-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-flagged" aria-hidden="true" /> MarkerGuard detects workflow signals, not health conditions. Every pause, calibration and back-read remains reviewable by an authorized lead.
          </footer>
        </>
      )}
    </div>
  );
}
