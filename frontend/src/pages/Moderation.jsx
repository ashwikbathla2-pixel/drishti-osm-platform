import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowRight, CheckCircle2, EyeOff, Gauge, Layers3,
  Loader2, RefreshCw, Route, Scale, ScanSearch, ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import StatusPill from "../components/StatusPill";
import { decideModeration, fetchModerationQueue } from "../lib/api";

const TIER_META = {
  high: { label: "High risk", pill: "rejected", bar: "bg-rejected" },
  medium: { label: "Focused check", pill: "flagged", bar: "bg-flagged" },
  low: { label: "Low risk", pill: "verified", bar: "bg-verified" },
};

function normaliseCase(item) {
  const score = Number(item.risk_score ?? item.score ?? item.risk ?? 0);
  const priority = item.priority || (score >= 75 ? "high" : score >= 45 ? "medium" : "low");
  return {
    ...item,
    case_id: item.case_id || item.id || item.moderation_id,
    candidate_code: item.candidate_code || item.bundle_id || "Anonymous script",
    question: item.question || item.q_no || "Question pending",
    risk_score: score,
    priority,
    route: item.route || (priority === "high" ? "blind_second_mark" : priority === "medium" ? "focused_check" : "auto_finalize"),
    signals: item.signals || item.risk_components || item.components || [],
    evidence: item.evidence || item.citations || [],
  };
}

function Metric({ icon: Icon, label, value, detail, tone = "text-foreground" }) {
  return (
    <div className="glass min-w-0 rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</span>
        <Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
      </div>
      <div className={`metric-number mt-3 font-display text-3xl ${tone}`}>{value}</div>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{detail}</p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="grid gap-4 lg:grid-cols-[0.78fr_1.22fr]" aria-label="Loading moderation cases">
      {[0, 1].map((item) => <div key={item} className="glass h-72 animate-pulse rounded-2xl" />)}
    </div>
  );
}

export default function Moderation() {
  const [cases, setCases] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const items = (await fetchModerationQueue()).map(normaliseCase);
      setCases(items);
      setActiveId((current) => current && items.some((item) => item.case_id === current) ? current : items[0]?.case_id || null);
    } catch (requestError) {
      setError("The moderation queue could not be loaded. Check the service and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => ({
    high: cases.filter((item) => item.priority === "high").length,
    medium: cases.filter((item) => item.priority === "medium").length,
    low: cases.filter((item) => item.priority === "low").length,
  }), [cases]);

  const filtered = useMemo(
    () => filter === "all" ? cases : cases.filter((item) => item.priority === filter),
    [cases, filter],
  );
  const active = cases.find((item) => item.case_id === activeId) || filtered[0] || null;
  const demoSafe = cases.some((item) => item._demo);

  const decide = async (action, label) => {
    if (!active) return;
    setBusy(action);
    try {
      await decideModeration(active.case_id, {
        action,
        route: action,
        reason: `Human moderator selected ${label.toLowerCase()} after reviewing the risk evidence.`,
      });
      const remaining = cases.filter((item) => item.case_id !== active.case_id);
      setCases(remaining);
      setActiveId(remaining[0]?.case_id || null);
      toast.success(`${active.case_id} routed to ${label}`);
    } catch (requestError) {
      toast.error("Decision was not saved. Retry when the moderation service is available.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-6" data-testid="moderation-studio">
      <PageHeader
        stage="OSM Moderator Console"
        title="Risk-Based Moderation Studio"
        description="Route only the answers that need intervention. Every risk score exposes its evidence; every consequential mark remains a human decision."
        right={(
          <button onClick={load} disabled={loading} className="glass inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-mono text-[10px] uppercase tracking-[0.15em] transition-colors hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh queue
          </button>
        )}
      />
      <ScanBeam />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Moderation queue summary">
        <Metric icon={Layers3} label="Open answers" value={cases.length} detail="Risk-ranked, not first-in-first-out" />
        <Metric icon={AlertTriangle} label="Blind second mark" value={counts.high} detail="High-risk answers held" tone="text-rejected" />
        <Metric icon={ScanSearch} label="Focused checks" value={counts.medium} detail="Single-issue verification" tone="text-flagged" />
        <Metric icon={ShieldCheck} label="Straight-through" value={counts.low} detail="Low-risk, human-finalized" tone="text-verified" />
      </section>

      {demoSafe && (
        <div className="flex items-start gap-3 border-l-2 border-[var(--accent)] bg-white/[0.025] px-4 py-3" role="status">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--accent)]" aria-hidden="true" />
          <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">Demo-safe evidence is active.</span> Decisions behave normally and can be demonstrated without a network connection.</p>
        </div>
      )}

      {error && (
        <div className="flex flex-col gap-3 border border-rejected/30 bg-rejected/10 p-4 sm:flex-row sm:items-center sm:justify-between" role="alert">
          <span className="text-sm text-rejected">{error}</span>
          <button onClick={load} className="min-h-11 border border-rejected/40 px-4 text-sm font-semibold text-rejected">Retry</button>
        </div>
      )}

      {loading ? <LoadingState /> : cases.length === 0 ? (
        <section className="glass rounded-2xl p-10 text-center" aria-live="polite">
          <CheckCircle2 className="mx-auto h-10 w-10 text-verified" aria-hidden="true" />
          <h2 className="mt-4 font-display text-3xl">Intervention queue cleared</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">Every held answer has been routed with a recorded human decision.</p>
          <button onClick={load} className="mt-6 min-h-12 bg-[var(--accent)] px-5 font-semibold text-background transition-colors hover:bg-foreground">Reload cases</button>
        </section>
      ) : (
        <section className="grid gap-5 xl:grid-cols-[0.78fr_1.22fr]">
          <div className="glass overflow-hidden rounded-2xl">
            <div className="border-b border-white/[0.08] p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <Route className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" />
                <h2 className="font-display text-xl">Intervention queue</h2>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Filter moderation cases">
                {[
                  ["all", "All", cases.length], ["high", "High", counts.high],
                  ["medium", "Focused", counts.medium], ["low", "Low", counts.low],
                ].map(([key, label, count]) => (
                  <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key}
                    className={`min-h-11 border px-3 text-xs font-semibold transition-colors ${filter === key ? "border-[var(--accent)] bg-[var(--accent)] text-background" : "border-white/[0.09] bg-white/[0.025] text-muted-foreground hover:text-foreground"}`}>
                    {label} <span className="font-mono">{count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-white/[0.07]">
              {filtered.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">No cases in this risk band.</p>
              ) : filtered.map((item) => {
                const meta = TIER_META[item.priority] || TIER_META.low;
                const selected = active?.case_id === item.case_id;
                return (
                  <button key={item.case_id} onClick={() => setActiveId(item.case_id)} aria-pressed={selected}
                    className={`w-full p-4 text-left transition-colors sm:p-5 ${selected ? "bg-[color:var(--accent)]/[0.07]" : "hover:bg-white/[0.025]"}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-foreground">{item.candidate_code}</div>
                        <div className="mt-1 text-sm text-muted-foreground">{item.question} · {item.subject}</div>
                      </div>
                      <StatusPill status={meta.pill} label={meta.label} />
                    </div>
                    <div className="mt-4 flex items-end gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex justify-between font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground"><span>Risk</span><span>{item.risk_score}/100</span></div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]" role="progressbar" aria-label={`${item.case_id} risk score`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={item.risk_score}>
                          <div className={`h-full ${meta.bar}`} style={{ width: `${Math.min(100, item.risk_score)}%` }} />
                        </div>
                      </div>
                      <span className="font-mono text-[10px] text-muted-foreground">{item.queue_age_minutes || 0}m</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {active && (
            <div className="space-y-4">
              <article className="glass-strong rounded-2xl p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Selected case · {active.case_id}</div>
                    <h2 className="mt-2 font-display text-3xl">{active.question} evidence trace</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{active.candidate_code} · {active.rubric_version || "Active rubric"}</p>
                  </div>
                  <div className="border border-white/[0.09] bg-black/20 px-4 py-3 text-right">
                    <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Composite risk</div>
                    <div className="metric-number mt-1 font-display text-4xl">{active.risk_score}<span className="text-lg text-muted-foreground">/100</span></div>
                  </div>
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-3">
                  <div className="border border-white/[0.08] bg-white/[0.025] p-4">
                    <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Locked human mark</div>
                    <div className="mt-1 font-display text-3xl">{active.human_mark ?? "—"}<span className="text-base text-muted-foreground">/{active.max_mark ?? "—"}</span></div>
                  </div>
                  <div className="border border-white/[0.08] bg-white/[0.025] p-4">
                    <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Evidence twin</div>
                    <div className="mt-1 font-display text-3xl text-[color:var(--accent)]">{active.ai_mark ?? "Abstain"}<span className="text-base text-muted-foreground">/{active.max_mark ?? "—"}</span></div>
                  </div>
                  <div className="border border-white/[0.08] bg-white/[0.025] p-4">
                    <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Recommended route</div>
                    <div className="mt-2 flex items-center gap-2 text-sm font-semibold"><EyeOff className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" />{active.route.replaceAll("_", " ")}</div>
                  </div>
                </div>

                <div className="mt-6">
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Why this answer was selected</h3>
                  <div className="mt-3 space-y-3">
                    {active.signals.map((signal, index) => {
                      const score = Number(signal.score ?? signal.value ?? signal.contribution ?? 0);
                      return (
                        <div key={signal.key || signal.label || index} className="border border-white/[0.07] bg-black/10 p-4">
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <div className="text-sm font-semibold">{signal.label || signal.key}</div>
                              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{signal.detail || signal.explanation || "Risk component recorded by the router."}</p>
                            </div>
                            <span className="shrink-0 font-mono text-xs text-[color:var(--accent)]">+{signal.contribution ?? score}</span>
                          </div>
                          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-label={`${signal.label || signal.key} signal`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={score}>
                            <div className="h-full bg-[var(--accent)]" style={{ width: `${Math.min(100, score)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {active.evidence.length > 0 && (
                  <div className="mt-6 border-l-2 border-[var(--accent)] pl-4">
                    <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Page and rubric citations</h3>
                    <ul className="mt-2 space-y-2">
                      {active.evidence.map((citation, index) => (
                        <li key={`${citation.page}-${citation.region}-${index}`} className="text-sm leading-relaxed">
                          <span className="font-mono text-[color:var(--accent)]">P{citation.page} · {citation.region} · {citation.rubric}</span>
                          <span className="text-muted-foreground"> — {citation.label || citation.text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>

              <div className="glass rounded-2xl p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <Scale className="mt-0.5 h-5 w-5 shrink-0 text-[color:var(--accent)]" aria-hidden="true" />
                  <div>
                    <h3 className="font-display text-xl">Human routing decision</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">The score explains priority only. It cannot alter marks or allege evaluator misconduct.</p>
                  </div>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  <button onClick={() => decide("focused_check", "a focused check")} disabled={!!busy}
                    className="min-h-12 border border-flagged/35 bg-flagged/10 px-3 text-xs font-semibold text-flagged transition-colors hover:bg-flagged/20 disabled:cursor-not-allowed disabled:opacity-50">
                    Focused check
                  </button>
                  <button onClick={() => decide("blind_second_mark", "blind second marking")} disabled={!!busy}
                    className="min-h-12 bg-[var(--accent)] px-3 text-xs font-semibold text-background transition-colors hover:bg-foreground disabled:cursor-not-allowed disabled:opacity-50">
                    {busy === "blind_second_mark" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-label="Saving decision" /> : <span className="inline-flex items-center gap-2">Blind second mark <ArrowRight className="h-4 w-4" aria-hidden="true" /></span>}
                  </button>
                  <button onClick={() => decide("finalize_current", "human finalization")} disabled={!!busy}
                    className="min-h-12 border border-verified/35 bg-verified/10 px-3 text-xs font-semibold text-verified transition-colors hover:bg-verified/20 disabled:cursor-not-allowed disabled:opacity-50">
                    Finalize current mark
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
