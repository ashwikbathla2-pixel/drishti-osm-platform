import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowRight, BookMarked, CheckCircle2, Clock3, Diff,
  FileSearch, GitBranch, History, Loader2, LockKeyhole, Plus, RefreshCw,
  RotateCcw, Save, ShieldCheck, Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import StatusPill from "../components/StatusPill";
import { createRubricVersion, decideRereview, fetchRubrics, impactRubric } from "../lib/api";

const EMPTY_DRAFT = {
  affected_question: "Q23",
  summary: "Accept equivalent phrasing for delegation of authority.",
  clarification: "Award the criterion when the response explains transfer of authority while accountability remains with the superior.",
};

function normaliseRubrics(data) {
  const list = Array.isArray(data) ? data : data?.items || data?.rubrics || (data ? [data] : []);
  return list.map((rubric) => ({
    ...rubric,
    rubric_id: rubric.rubric_id || rubric.id,
    versions: rubric.versions || rubric.history || [],
  }));
}

function Metric({ icon: Icon, label, value, detail, tone = "text-foreground" }) {
  return (
    <div className="glass rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3"><span className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">{label}</span><Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" /></div>
      <div className={`metric-number mt-3 font-display text-3xl ${tone}`}>{value}</div>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{detail}</p>
    </div>
  );
}

export default function RubricLab() {
  const [rubrics, setRubrics] = useState([]);
  const [activeRubricId, setActiveRubricId] = useState("");
  const [draftOpen, setDraftOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [newVersion, setNewVersion] = useState(null);
  const [impact, setImpact] = useState(null);
  const [selectedReviewId, setSelectedReviewId] = useState("");
  const [reviewMark, setReviewMark] = useState("");
  const [reviewReason, setReviewReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const items = normaliseRubrics(await fetchRubrics());
      setRubrics(items);
      setActiveRubricId((current) => current || items[0]?.rubric_id || "");
    } catch (requestError) {
      setError("Rubric history could not be loaded. Check the service and retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const activeRubric = rubrics.find((rubric) => rubric.rubric_id === activeRubricId) || rubrics[0];
  const versions = useMemo(() => {
    const items = [...(activeRubric?.versions || [])];
    if (newVersion && !items.some((version) => version.version_id === newVersion.version_id)) items.unshift(newVersion);
    return items;
  }, [activeRubric, newVersion]);
  const impactCases = impact?.cases || impact?.items || impact?.affected_cases || [];
  const activeReview = impactCases.find((item) => (item.rereview_id || item.id) === selectedReviewId) || impactCases[0];
  const demoSafe = activeRubric?._demo || impact?._demo || newVersion?._demo;

  useEffect(() => {
    if (impactCases.length && !impactCases.some((item) => (item.rereview_id || item.id) === selectedReviewId)) {
      setSelectedReviewId(impactCases[0].rereview_id || impactCases[0].id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [impact]);

  const submitDraft = async (event) => {
    event.preventDefault();
    if (!draft.summary.trim() || !draft.clarification.trim()) {
      toast.error("Add a change summary and an exact marking clarification.");
      return;
    }
    setBusy("draft");
    try {
      const version = await createRubricVersion(activeRubric.rubric_id, {
        ...draft,
        author: "Scheme Cell",
        summary: draft.summary.trim(),
        clarification: draft.clarification.trim(),
      });
      setNewVersion(version);
      setDraftOpen(false);
      setImpact(null);
      toast.success(`${version.version_id || "New rubric version"} saved as a draft`);
    } catch (requestError) {
      toast.error("Draft version was not saved. Try again.");
    } finally {
      setBusy("");
    }
  };

  const runImpact = async () => {
    if (!activeRubric) return;
    setBusy("impact");
    try {
      const result = await impactRubric(activeRubric.rubric_id, {
        version_id: newVersion?.version_id || activeRubric.active_version,
        question: newVersion?.affected_question || draft.affected_question,
      });
      setImpact(result);
      setReviewMark("");
      setReviewReason("");
      toast.success(`${result.potentially_affected ?? (result.cases || []).length} answers identified — zero marks changed`);
    } catch (requestError) {
      toast.error("Impact preview failed. No scripts or marks were changed.");
    } finally {
      setBusy("");
    }
  };

  const submitReview = async (event) => {
    event.preventDefault();
    if (!activeReview || reviewMark === "") {
      toast.error("Enter a fresh blind mark before recording the decision.");
      return;
    }
    const maxMark = Number(activeReview.max_mark ?? 6);
    const mark = Number(reviewMark);
    if (Number.isNaN(mark) || mark < 0 || mark > maxMark) {
      toast.error(`Enter a mark between 0 and ${maxMark}.`);
      return;
    }
    setBusy("review");
    try {
      const reviewId = activeReview.rereview_id || activeReview.id;
      await decideRereview(reviewId, { mark, reason: reviewReason.trim() || "Fresh blind review against the clarified rubric." });
      setImpact((current) => ({
        ...current,
        cases: (current.cases || []).map((item) => (item.rereview_id || item.id) === reviewId ? { ...item, status: "decided", fresh_mark: mark } : item),
        reopened: Number(current.reopened || 0) + 1,
      }));
      setReviewMark("");
      setReviewReason("");
      toast.success("Fresh mark sealed. Previous decision remains preserved in the audit trail.");
    } catch (requestError) {
      toast.error("Re-review decision was not saved. Try again.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-6" data-testid="rubric-lab">
      <PageHeader
        stage="Rubric Time Machine"
        title="Version, Preview, Re-Review"
        description="Correct a marking scheme without silently rewriting results. Every clarification is versioned, impact-previewed and applied through fresh human review."
        right={(
          <div className="flex flex-col gap-2 sm:flex-row">
            <button onClick={load} disabled={loading} aria-label="Refresh rubric history" className="glass inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 font-mono text-[10px] uppercase tracking-[0.15em] transition-colors hover:bg-white/[0.06] disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh</button>
            <button onClick={() => setDraftOpen((open) => !open)} aria-expanded={draftOpen}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-background transition-colors hover:bg-foreground">
              <Plus className="h-4 w-4" aria-hidden="true" /> New version
            </button>
          </div>
        )}
      />
      <ScanBeam />

      {error && (
        <div className="flex flex-col gap-3 border border-rejected/30 bg-rejected/10 p-4 sm:flex-row sm:items-center sm:justify-between" role="alert"><span className="text-sm text-rejected">{error}</span><button onClick={load} className="min-h-11 border border-rejected/40 px-4 text-sm font-semibold text-rejected">Retry</button></div>
      )}

      {loading && !activeRubric ? (
        <div className="grid gap-4 sm:grid-cols-3" aria-label="Loading rubric history">{[0, 1, 2].map((item) => <div key={item} className="glass h-32 animate-pulse rounded-2xl" />)}</div>
      ) : activeRubric && (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Rubric safety summary">
            <Metric icon={BookMarked} label="Active scheme" value={activeRubric.active_version || versions.find((item) => item.status === "active")?.version_id || "—"} detail={activeRubric.subject || "Business Studies"} tone="text-[color:var(--accent)]" />
            <Metric icon={History} label="Preserved versions" value={versions.length} detail="No version is overwritten" />
            <Metric icon={FileSearch} label="Potential impact" value={impact?.potentially_affected ?? "—"} detail="Candidates, before review" tone={impact ? "text-flagged" : "text-muted-foreground"} />
            <Metric icon={ShieldCheck} label="Automatic mark changes" value="0" detail="Human authorization required" tone="text-verified" />
          </section>

          {demoSafe && (
            <div className="flex items-start gap-3 border-l-2 border-[var(--accent)] bg-white/[0.025] px-4 py-3" role="status"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--accent)]" aria-hidden="true" /><p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">Deterministic impact corpus active.</span> The preview remains reproducible when the demo laptop is offline.</p></div>
          )}

          {draftOpen && (
            <form onSubmit={submitDraft} className="glass-strong rounded-2xl p-5 sm:p-6" aria-labelledby="new-version-heading">
              <div className="flex items-start gap-3"><GitBranch className="mt-1 h-5 w-5 text-[color:var(--accent)]" aria-hidden="true" /><div><h2 id="new-version-heading" className="font-display text-2xl">Draft a protected scheme version</h2><p className="mt-1 text-xs text-muted-foreground">A draft cannot affect scripts until impact analysis and independent approval are complete.</p></div></div>
              <div className="mt-5 grid gap-4 lg:grid-cols-[0.28fr_0.72fr]">
                <div>
                  <label htmlFor="affected-question" className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">Affected question</label>
                  <select id="affected-question" value={draft.affected_question} onChange={(event) => setDraft((current) => ({ ...current, affected_question: event.target.value }))}
                    className="mt-2 min-h-12 w-full border border-white/[0.1] bg-black/30 px-3 text-base outline-none focus:border-[var(--accent)]">
                    {["Q12", "Q18", "Q23"].map((question) => <option key={question}>{question}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="change-summary" className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">Change summary</label>
                  <input id="change-summary" value={draft.summary} onChange={(event) => setDraft((current) => ({ ...current, summary: event.target.value }))}
                    className="mt-2 min-h-12 w-full border border-white/[0.1] bg-black/30 px-3 text-base outline-none focus:border-[var(--accent)]" />
                </div>
              </div>
              <div className="mt-4">
                <label htmlFor="exact-clarification" className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">Exact marking clarification</label>
                <textarea id="exact-clarification" rows={3} value={draft.clarification} onChange={(event) => setDraft((current) => ({ ...current, clarification: event.target.value }))}
                  className="mt-2 w-full border border-white/[0.1] bg-black/30 px-3 py-3 text-base leading-relaxed outline-none focus:border-[var(--accent)]" />
                <p className="mt-1 text-xs text-muted-foreground">Write the criterion so another evaluator can apply it without interpretation.</p>
              </div>
              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setDraftOpen(false)} className="min-h-12 border border-white/[0.1] px-5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">Cancel</button>
                <button type="submit" disabled={busy === "draft"} className="inline-flex min-h-12 items-center justify-center gap-2 bg-[var(--accent)] px-5 text-sm font-semibold text-background transition-colors hover:bg-foreground disabled:opacity-50">
                  {busy === "draft" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />} Save draft version
                </button>
              </div>
            </form>
          )}

          <section className="grid gap-5 xl:grid-cols-[0.72fr_1.28fr]">
            <article className="glass overflow-hidden rounded-2xl">
              <div className="border-b border-white/[0.08] p-5">
                <div className="flex items-center gap-2"><History className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-xl">Version ledger</h2></div>
                <p className="mt-1 text-xs text-muted-foreground">Newest first · author and approver remain distinct.</p>
              </div>
              <ol className="divide-y divide-white/[0.07]">
                {versions.map((version, index) => (
                  <li key={version.version_id || index} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div><div className="font-mono text-xs text-foreground">{version.version_id || `Version ${version.number}`}</div><div className="mt-1 text-xs text-muted-foreground">{version.created_at ? new Date(version.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Timestamp pending"}</div></div>
                      <StatusPill status={version.status === "active" ? "verified" : version.status === "draft" ? "flagged" : "neutral"} label={version.status || "preserved"} />
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-foreground/90">{version.summary || version.change_summary}</p>
                    <div className="mt-3 grid gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground"><span>Author · {version.author || "Scheme Cell"}</span><span>Approver · {version.approver || "Independent approval pending"}</span><span>Question · {version.affected_question || "All"}</span></div>
                  </li>
                ))}
              </ol>
            </article>

            <div className="space-y-5">
              <article className="glass-strong rounded-2xl p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2"><Diff className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-2xl">Impact preview</h2></div>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">Search evidence citations for the changed criterion. This creates a candidate set, never an automatic mark change.</p>
                  </div>
                  <StatusPill status="verified" label="Preview only · 0 changed" />
                </div>
                <button onClick={runImpact} disabled={busy === "impact"}
                  className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 bg-[var(--accent)] px-5 text-sm font-semibold text-background transition-colors hover:bg-foreground disabled:opacity-50">
                  {busy === "impact" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileSearch className="h-4 w-4" aria-hidden="true" />} Run protected impact preview
                </button>

                {impact && (
                  <div className="mt-5 border-t border-white/[0.08] pt-5" aria-live="polite">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="bg-white/[0.025] p-4"><div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Responses scanned</div><div className="metric-number mt-1 font-display text-2xl">{Number(impact.scanned_responses || 0).toLocaleString()}</div></div>
                      <div className="bg-flagged/[0.08] p-4"><div className="font-mono text-[9px] uppercase tracking-[0.14em] text-flagged">Potentially affected</div><div className="metric-number mt-1 font-display text-2xl text-flagged">{impact.potentially_affected ?? impactCases.length}</div></div>
                      <div className="bg-verified/[0.08] p-4"><div className="font-mono text-[9px] uppercase tracking-[0.14em] text-verified">Marks auto-changed</div><div className="metric-number mt-1 font-display text-2xl text-verified">0</div></div>
                    </div>
                    <p className="mt-4 border-l-2 border-flagged pl-3 text-sm leading-relaxed text-muted-foreground">{impact.reason || "Responses were selected because their evidence may match the proposed clarification."}</p>
                  </div>
                )}
              </article>

              {impact && impactCases.length > 0 && (
                <article className="glass rounded-2xl p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div><div className="flex items-center gap-2"><RotateCcw className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-2xl">Blind re-review queue</h2></div><p className="mt-1 text-xs text-muted-foreground">The previous mark remains hidden until a fresh decision is sealed.</p></div>
                    <StatusPill status="flagged" label={`${impactCases.filter((item) => item.status !== "decided").length} pending`} />
                  </div>

                  <div className="mt-5 grid gap-4 lg:grid-cols-[0.46fr_0.54fr]">
                    <div className="space-y-2" role="list" aria-label="Affected responses">
                      {impactCases.map((item) => {
                        const id = item.rereview_id || item.id;
                        const selected = activeReview && (activeReview.rereview_id || activeReview.id) === id;
                        return (
                          <button key={id} onClick={() => { setSelectedReviewId(id); setReviewMark(""); setReviewReason(""); }} aria-pressed={selected}
                            className={`min-h-16 w-full border p-3 text-left transition-colors ${selected ? "border-[var(--accent)] bg-[color:var(--accent)]/[0.06]" : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.04]"}`}>
                            <div className="flex items-center justify-between gap-2"><span className="font-mono text-[10px]">{item.candidate_code}</span>{item.status === "decided" && <CheckCircle2 className="h-4 w-4 text-verified" aria-label="Reviewed" />}</div>
                            <div className="mt-1 text-xs text-muted-foreground">{item.question} · Page {item.page}</div>
                          </button>
                        );
                      })}
                    </div>

                    {activeReview && (
                      <form onSubmit={submitReview} className="border border-white/[0.09] bg-black/20 p-4">
                        <div className="flex items-center gap-2 text-[color:var(--accent)]"><LockKeyhole className="h-4 w-4" aria-hidden="true" /><span className="font-mono text-[9px] uppercase tracking-[0.15em]">Previous mark concealed</span></div>
                        <div className="mt-4 font-mono text-xs">{activeReview.candidate_code} · {activeReview.question} · P{activeReview.page}</div>
                        <blockquote className="mt-3 border-l-2 border-white/[0.12] pl-3 text-sm italic leading-relaxed text-muted-foreground">“{activeReview.evidence || "Response evidence available in the secured page viewer."}”</blockquote>
                        <div className="mt-4">
                          <label htmlFor="fresh-mark" className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Fresh blind mark</label>
                          <div className="mt-2 flex items-center gap-2"><input id="fresh-mark" type="number" min="0" max={activeReview.max_mark || 6} value={reviewMark} onChange={(event) => setReviewMark(event.target.value)} disabled={activeReview.status === "decided"}
                            className="min-h-12 min-w-0 flex-1 border border-white/[0.1] bg-black/30 px-3 text-base outline-none focus:border-[var(--accent)] disabled:opacity-50" /><span className="font-mono text-xs text-muted-foreground">/ {activeReview.max_mark || 6}</span></div>
                        </div>
                        <div className="mt-3">
                          <label htmlFor="review-reason" className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Reviewer note</label>
                          <textarea id="review-reason" rows={2} value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} disabled={activeReview.status === "decided"}
                            className="mt-2 w-full border border-white/[0.1] bg-black/30 px-3 py-2 text-base outline-none focus:border-[var(--accent)] disabled:opacity-50" placeholder="Evidence applied against clarified criterion" />
                        </div>
                        <button type="submit" disabled={busy === "review" || activeReview.status === "decided"}
                          className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 bg-[var(--accent)] px-4 text-xs font-semibold text-background transition-colors hover:bg-foreground disabled:cursor-not-allowed disabled:opacity-45">
                          {busy === "review" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : activeReview.status === "decided" ? <><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Decision sealed</> : <>Seal fresh decision <ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
                        </button>
                      </form>
                    )}
                  </div>
                </article>
              )}
            </div>
          </section>

          <footer className="flex items-start gap-3 border-t border-white/[0.08] pt-4 text-xs leading-relaxed text-muted-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-flagged" aria-hidden="true" /> Activating a version requires an independent approver. Impact preview identifies possible cases; only authorized blind re-review can change an awarded mark.</footer>
        </>
      )}
    </div>
  );
}
