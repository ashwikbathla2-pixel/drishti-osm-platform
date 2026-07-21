import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCheck,
  CheckCircle2,
  Eye,
  FileSearch,
  Inbox,
  Link2,
  Loader2,
  LockKeyhole,
  MapPinned,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import StatusPill from "../components/StatusPill";
import PageViewer from "../components/PageViewer";
import {
  aiReadBundle,
  bundlePageImageUrl,
  fetchAnswerMap,
  fetchBundleDetail,
  fetchQueue,
  fetchScheme,
  submitEvaluation,
} from "../lib/api";
import { toast } from "sonner";

function fmtDate(value) {
  try {
    return new Date(value).toLocaleDateString(undefined, { day: "2-digit", month: "short" });
  } catch {
    return value;
  }
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  return Object.entries(value).map(([key, item]) => (
    typeof item === "object" && item !== null ? { name: key, ...item } : { name: key, value: item }
  ));
}

function buildFallbackAnswerMap(scheme, pageCount) {
  const safePageCount = Math.max(Number(pageCount) || 1, 1);
  return {
    status: "provisional",
    source: "local_fallback",
    items: scheme.map((question, index) => {
      const pageNo = Math.min(safePageCount, Math.floor(index / 2) + 1);
      return {
        q_no: question.q_no,
        page_nos: [pageNo],
        regions: [{ page_no: pageNo, source: "provisional page association" }],
        continuation_detected: false,
        unexpected_continuation: false,
        blank_classification: "unknown",
        confidence: 0,
      };
    }),
  };
}

function normalizeAnswerMap(response) {
  if (!response) return null;
  const rawItems = response.items || response.questions || response.answer_map || [];
  return {
    ...response,
    status: response.status || (response._demo ? "provisional" : "verified"),
    source: response.source || (response._demo ? "demo_seed" : undefined),
    items: rawItems.map((item) => {
      const pageNumbers = item.page_nos || item.pages || (item.page_no ? [item.page_no] : []);
      const rawRegions = item.regions || [];
      return {
        ...item,
        q_no: item.q_no || item.question,
        page_nos: pageNumbers,
        regions: rawRegions.map((region, index) => (
          typeof region === "string"
            ? { page_no: pageNumbers[index] || pageNumbers[0], source: region }
            : region
        )),
        continuation_detected: item.continuation_detected ?? pageNumbers.length > 1,
        unexpected_continuation: Boolean(item.unexpected_continuation),
      };
    }),
  };
}

function pageRegionLabel(region) {
  if (!region) return "Mapped answer region";
  const source = region.source || region.label || region.region;
  if (source) return String(source).replaceAll("_", " ");
  if (Array.isArray(region.bbox) && region.bbox.length === 4) {
    return `region ${region.bbox.map((value) => Math.round(Number(value))).join(" · ")}`;
  }
  if (region.bbox && typeof region.bbox === "object") {
    return `region ${Object.values(region.bbox).map((value) => Math.round(Number(value))).join(" · ")}`;
  }
  return "Mapped answer region";
}

function riskDetails(aiMark, humanMark, maxMark, mapping) {
  const supplied = asArray(aiMark?.risk_components || aiMark?.risk_factors).map((factor) => ({
    label: factor.label || factor.name || factor.type || "Risk signal",
    score: Number(factor.contribution ?? factor.score ?? factor.points ?? factor.value ?? 0),
    reason: factor.reason || factor.detail || factor.message,
  }));

  const missingCitation =
    aiMark &&
    aiMark.reading_status !== "unable_to_read" &&
    aiMark.ai_mark !== null &&
    citationList(aiMark).length === 0;

  if (supplied.length) {
    if (missingCitation) supplied.push({ label: "Citation missing", score: 30, reason: "A scored recommendation must cite visible evidence." });
    const suppliedScore = Number(aiMark?.risk_score ?? supplied.reduce((sum, factor) => sum + factor.score, 0));
    return { score: Math.max(0, Math.min(100, Math.round(suppliedScore))), factors: supplied };
  }

  const factors = [];
  const status = aiMark?.reading_status || (aiMark?.ai_mark == null ? "unable_to_read" : "scored");
  const confidence = Number(aiMark?.confidence ?? 0);
  const aiValue = aiMark?.ai_mark;
  if (status === "unable_to_read" || aiValue === null) {
    factors.push({ label: "Reading uncertainty", score: 38, reason: aiMark?.abstention_reason || "Evidence Twin could not read this answer reliably." });
  }
  if (confidence > 0 && confidence < 0.7) {
    factors.push({ label: "Low AI confidence", score: Math.round((0.7 - confidence) * 40), reason: `${Math.round(confidence * 100)}% confidence` });
  }
  if (aiValue !== null && aiValue !== undefined && humanMark !== "" && humanMark !== undefined) {
    const gap = Math.abs(Number(humanMark) - Number(aiValue));
    if (gap > 0) factors.push({ label: "Mark disagreement", score: Math.min(36, Math.round((gap / Math.max(Number(maxMark), 1)) * 45)), reason: `${gap} mark difference` });
  }
  if (Number(humanMark) === 0 || Number(humanMark) === Number(maxMark)) {
    factors.push({ label: "Boundary mark", score: 8, reason: Number(humanMark) === 0 ? "Zero mark check" : "Maximum mark check" });
  }
  if (mapping?.unexpected_continuation) {
    factors.push({ label: "Unexpected continuation", score: 24, reason: "Answer continues outside its expected page region." });
  }
  if (aiMark?.needs_human_review) {
    factors.push({ label: "Evidence review", score: 18, reason: "The independent read requested human review." });
  }
  if (missingCitation) {
    factors.push({ label: "Citation missing", score: 30, reason: "A scored recommendation without visible evidence cannot finalize automatically." });
  }
  return {
    score: Math.min(100, factors.reduce((sum, factor) => sum + factor.score, 0)),
    factors,
  };
}

function riskTone(score) {
  if (score >= 70) return { label: "High risk", text: "text-rejected", border: "border-rejected/35", bg: "bg-rejected/5", status: "rejected" };
  if (score >= 40) return { label: "Focused check", text: "text-flagged", border: "border-flagged/35", bg: "bg-flagged/5", status: "flagged" };
  return { label: "Low risk", text: "text-verified", border: "border-verified/20", bg: "bg-verified/[0.035]", status: "verified" };
}

function citationList(aiMark) {
  if (Array.isArray(aiMark?.evidence_citations)) return aiMark.evidence_citations;
  if (Array.isArray(aiMark?.citations)) return aiMark.citations;
  return (aiMark?.rubric_breakdown || [])
    .filter((item) => item.evidence)
    .map((item) => ({
      page_no: item.page_no,
      region: item.region,
      rubric_criterion: item.criterion,
      visible_evidence: item.evidence,
    }));
}

function AnswerMapSummary({ answerMap, schemeLength, loading }) {
  const items = answerMap?.items || [];
  const mapped = items.filter((item) => (item.page_nos || item.regions || []).length > 0).length;
  const continuations = items.filter((item) => item.continuation_detected).length;
  const unexpected = items.filter((item) => item.unexpected_continuation).length;

  return (
    <section className="rounded-2xl glass p-4" aria-labelledby="answer-map-heading">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
            <MapPinned className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div id="answer-map-heading" className="font-display text-lg">AnswerMap</div>
            <p className="font-sans text-xs leading-relaxed text-muted-foreground">Question-to-page evidence regions from the verified script manifest.</p>
          </div>
        </div>
        {loading ? <Loader2 className="h-4 w-4 animate-spin text-accent" aria-label="Loading AnswerMap" /> : (
          <StatusPill
            status={answerMap?.status === "verified" ? "verified" : answerMap?.status === "blocked" ? "rejected" : "flagged"}
            label={answerMap?.status || "pending"}
          />
        )}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2">
        {[
          ["Mapped", `${mapped}/${schemeLength}`],
          ["Continuations", continuations],
          ["Unexpected", unexpected],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
            <dt className="font-mono uppercase tracking-[0.1em] text-[8px] text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-mono text-base tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {answerMap?.source === "local_fallback" && (
        <p className="mt-3 flex items-start gap-1.5 font-sans text-[11px] leading-relaxed text-flagged">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Provisional page associations are shown until the verified AnswerMap service reconnects.
        </p>
      )}
    </section>
  );
}

export default function Marking() {
  const [queue, setQueue] = useState([]);
  const [scheme, setScheme] = useState([]);
  const [bundle, setBundle] = useState(null);
  const [marks, setMarks] = useState({});
  const [ai, setAi] = useState(null);
  const [pagesViewed, setPagesViewed] = useState([]);
  const [answerMap, setAnswerMap] = useState(null);
  const [mapBusy, setMapBusy] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [humanLocked, setHumanLocked] = useState(false);
  const [submissionResult, setSubmissionResult] = useState(null);
  const markingStartedAt = useRef(Date.now());

  const loadQueue = () => {
    setQueueBusy(true);
    return fetchQueue()
      .then(setQueue)
      .catch(() => toast.error("Could not refresh the evaluation queue"))
      .finally(() => setQueueBusy(false));
  };

  useEffect(() => {
    loadQueue();
    fetchScheme().then((response) => setScheme(response.scheme || [])).catch(() => toast.error("Marking scheme unavailable"));
  }, []);

  const loadAnswerMap = async (bundleId, pageCount) => {
    setMapBusy(true);
    try {
      const response = await fetchAnswerMap(bundleId);
      setAnswerMap(normalizeAnswerMap(response));
    } catch (error) {
      setAnswerMap(buildFallbackAnswerMap(scheme, pageCount));
    } finally {
      setMapBusy(false);
    }
  };

  const open = async (item) => {
    setOpeningId(item.bundle_id);
    try {
      const detail = await fetchBundleDetail(item.bundle_id);
      const priorEvaluation = detail.evaluation || {};
      const locked = Boolean(priorEvaluation.human_locked || priorEvaluation.final);
      setBundle(detail);
      setMarks(priorEvaluation.marks || {});
      setAi(locked && detail.ai_reading?.revealed !== false ? detail.ai_reading : null);
      setPagesViewed(priorEvaluation.pages_viewed || []);
      setHumanLocked(locked);
      setSubmissionResult(null);
      setAnswerMap(normalizeAnswerMap(detail.answer_map));
      markingStartedAt.current = Date.now();
      loadAnswerMap(item.bundle_id, detail.page_count);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not open this booklet");
    } finally {
      setOpeningId(null);
    }
  };

  const closeWorkspace = () => {
    setBundle(null);
    setMarks({});
    setAi(null);
    setPagesViewed([]);
    setAnswerMap(null);
    setHumanLocked(false);
    setSubmissionResult(null);
  };

  const runAi = async () => {
    if (!humanLocked) {
      toast.error("Lock the human final mark before opening the Evidence Twin");
      return null;
    }
    setAiBusy(true);
    try {
      const response = await aiReadBundle(bundle.bundle_id);
      if (response.revealed === false || !Array.isArray(response.marks)) {
        toast.error("Evidence Twin is still sealed by the human-first guard");
        return null;
      }
      setAi(response);
      toast.success(`Evidence Twin revealed · ${response.total_ai_mark}/${response.max_total}`);
      return response;
    } catch (error) {
      toast.error("Evidence Twin could not complete · the human mark remains authoritative");
      return null;
    } finally {
      setAiBusy(false);
    }
  };

  const aiByNo = useMemo(
    () => ai?.marks ? Object.fromEntries(ai.marks.map((mark) => [mark.q_no, mark])) : {},
    [ai],
  );
  const answerByNo = useMemo(
    () => Object.fromEntries((answerMap?.items || []).map((item) => [item.q_no, item])),
    [answerMap],
  );

  const setMark = (questionNo, maxMark, value) => {
    if (humanLocked) return;
    if (value === "") {
      setMarks((current) => ({ ...current, [questionNo]: "" }));
      return;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    const numeric = Math.max(0, Math.min(parsed, maxMark));
    setMarks((current) => ({ ...current, [questionNo]: numeric }));
  };

  const total = Object.values(marks).reduce((sum, value) => sum + (Number(value) || 0), 0);
  const allMarked = scheme.length > 0 && scheme.every((question) => marks[question.q_no] !== undefined && marks[question.q_no] !== "");
  const allViewed = Boolean(bundle) && pagesViewed.length >= bundle.page_count;
  const rubricVersionId = bundle?.rubric_version_id || bundle?.evaluation?.rubric_version_id || "BST-2026-v1";

  const questionRisk = useMemo(() => scheme.map((question) => {
    const aiMark = aiByNo[question.q_no];
    if (!aiMark) return null;
    return {
      qNo: question.q_no,
      ...riskDetails(aiMark, marks[question.q_no], question.marks, answerByNo[question.q_no]),
    };
  }).filter(Boolean), [aiByNo, answerByNo, marks, scheme]);
  const highRiskCount = questionRisk.filter((item) => item.score >= 70).length;
  const focusedCheckCount = questionRisk.filter((item) => item.score >= 40 && item.score < 70).length;

  const submit = async (final) => {
    if (humanLocked) return;
    if (final && (!allMarked || !allViewed)) {
      toast.error(!allMarked ? "Mark every question before locking the final decision." : "View all booklet pages before locking the final decision.");
      return;
    }
    setSubmitting(true);
    try {
      const cleaned = Object.fromEntries(
        Object.entries(marks).filter(([, value]) => value !== "").map(([key, value]) => [key, Number(value)]),
      );
      const options = {
        rubric_version_id: rubricVersionId,
        human_locked: final,
        marking_seconds: Math.max(1, Math.round((Date.now() - markingStartedAt.current) / 1000)),
      };
      const response = await submitEvaluation(bundle.bundle_id, cleaned, pagesViewed, final, options);
      if (final) {
        setHumanLocked(true);
        setSubmissionResult(response);
        setBundle((current) => ({
          ...current,
          evaluation: {
            ...(current.evaluation || {}),
            marks: cleaned,
            pages_viewed: pagesViewed,
            final: true,
            human_locked: true,
            rubric_version_id: response.rubric_version_id || rubricVersionId,
          },
        }));
        toast.success("Human mark locked · opening the independent Evidence Twin");
        loadQueue();
        setAiBusy(true);
        try {
          const reading = await aiReadBundle(bundle.bundle_id);
          if (reading?.revealed !== false && Array.isArray(reading?.marks)) {
            setAi(reading);
            toast.success(`${response.moderation_cases_created ?? response.deviations_created ?? 0} moderation case(s) routed from explainable risk`);
          } else {
            toast.warning("Human mark is secure; Evidence Twin remains temporarily sealed");
          }
        } catch (error) {
          toast.warning("Human mark is secure; Evidence Twin can be retried without changing it");
        } finally {
          setAiBusy(false);
        }
      } else {
        toast.success("Draft saved · Evidence Twin remains sealed");
      }
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (!bundle) {
    return (
      <div className="space-y-10">
        <PageHeader
          stage="Blind Evaluation · Human First"
          title="Booklet Evaluation Workspace"
          description="Follow the verified AnswerMap, enter the official human mark, and reveal independent AI evidence only after the final decision is locked."
          right={(
            <button
              type="button"
              onClick={loadQueue}
              disabled={queueBusy}
              data-testid="sync-queue"
              className="min-h-11 inline-flex items-center gap-2 rounded-full glass px-5 py-2.5 font-mono uppercase tracking-[0.15em] text-[10px] hover:bg-white/5 transition-colors disabled:cursor-wait disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              {queueBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />} {queueBusy ? "Syncing…" : "Sync queue"}
            </button>
          )}
        />
        <ScanBeam />

        <section className="rounded-2xl border border-accent/15 bg-accent/[0.035] p-4" aria-label="Human-first evaluation protocol">
          <div className="flex items-start gap-3">
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <div>
              <div className="font-mono uppercase tracking-[0.16em] text-[9px] text-accent">Anchoring protection is active</div>
              <p className="mt-1 max-w-3xl font-sans text-xs leading-relaxed text-muted-foreground">No evaluator can see an AI score, rationale, or confidence before submitting their independent human decision. AI can route review but cannot change marks.</p>
            </div>
          </div>
        </section>

        <div className="rounded-2xl glass overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="border-b border-white/[0.06]">
                  {['Candidate', 'Subject', 'Pages', 'Ingested', 'ScriptDNA', ''].map((heading) => (
                    <th key={heading} scope="col" className="text-left font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground px-5 py-3">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {queue.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-16 text-center">
                      {queueBusy ? <Loader2 className="h-8 w-8 animate-spin text-accent mx-auto" aria-hidden="true" /> : <Inbox className="h-8 w-8 text-muted-foreground mx-auto" aria-hidden="true" />}
                      <p className="font-sans text-sm text-muted-foreground mt-3">{queueBusy ? "Loading verified booklets…" : <>Queue is empty. Operators add verified booklets from <span className="text-accent">Scan Intelligence</span>.</>}</p>
                    </td>
                  </tr>
                )}
                {queue.map((item) => {
                  const manifestStatus = item.manifest_status || item.manifest?.status || "verified";
                  const blocked = manifestStatus === "blocked";
                  return (
                    <tr key={item.bundle_id} className="border-b border-white/[0.03] hover:bg-white/[0.02] transition-colors" data-testid={`queue-row-${item.bundle_id}`}>
                      <td className="px-5 py-4 font-mono text-xs">{item.candidate_code}</td>
                      <td className="px-5 py-4 font-sans text-sm text-muted-foreground">{item.subject}</td>
                      <td className="px-5 py-4 font-mono text-sm tabular-nums">{item.page_count}</td>
                      <td className="px-5 py-4 font-mono text-xs text-muted-foreground">{fmtDate(item.ingested_at)}</td>
                      <td className="px-5 py-4"><StatusPill status={blocked ? "rejected" : manifestStatus === "verified" ? "verified" : "flagged"} label={manifestStatus} /></td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => open(item)}
                          disabled={blocked || Boolean(openingId)}
                          title={blocked ? "Resolve ScriptDNA blockers before evaluation" : "Open blind evaluation workspace"}
                          data-testid={`grade-${item.bundle_id}`}
                          className="min-h-11 rounded-full bg-accent text-[#050505] font-mono uppercase tracking-[0.15em] text-[10px] px-4 py-2 hover:bg-white transition-colors disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          {openingId === item.bundle_id ? (
                            <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Opening…</span>
                          ) : blocked ? "Manifest blocked" : "Mark booklet"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        stage={`Blind Evaluation · ${humanLocked ? "Human Decision Locked" : "Evidence Twin Sealed"}`}
        title="Marking Booklet"
        description={`${bundle.candidate_code} · Rubric ${rubricVersionId}`}
      />

      <div className="grid xl:grid-cols-[minmax(0,1.15fr)_minmax(380px,0.85fr)] gap-6">
        <PageViewer
          title={bundle.candidate_code}
          pageCount={bundle.page_count}
          getImageUrl={(pageNo) => bundlePageImageUrl(bundle.bundle_id, pageNo)}
          onBack={closeWorkspace}
          onViewedChange={(viewedNow) => setPagesViewed((current) => [...new Set([...current, ...viewedNow])])}
        />

        <aside className="space-y-4" aria-label="Evaluation controls">
          <section className="rounded-2xl glass p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">Candidate</div>
                <div className="font-mono text-sm mt-1 break-all">{bundle.candidate_code}</div>
                <div className="font-sans text-sm text-muted-foreground">{bundle.subject}</div>
              </div>
              <StatusPill status={humanLocked ? "verified" : "flagged"} label={humanLocked ? "mark locked" : "marking"} />
            </div>
          </section>

          <AnswerMapSummary answerMap={answerMap} schemeLength={scheme.length} loading={mapBusy} />

          <section className={`rounded-2xl p-4 ${humanLocked ? "glass-strong" : "border border-accent/20 bg-accent/[0.035]"}`} data-testid="ai-second-reader" aria-labelledby="evidence-twin-heading">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${humanLocked ? "border-verified/25 bg-verified/10 text-verified" : "border-accent/25 bg-accent/10 text-accent"}`}>
                  {humanLocked ? <Bot className="h-4 w-4" aria-hidden="true" /> : <LockKeyhole className="h-4 w-4" aria-hidden="true" />}
                </span>
                <div>
                  <div id="evidence-twin-heading" className="font-display text-lg">Blind Evidence Twin</div>
                  <p className="mt-0.5 font-sans text-xs leading-relaxed text-muted-foreground">
                    {humanLocked ? "Human marks are immutable. AI evidence can now be compared without anchoring." : "AI marks, evidence and confidence stay sealed until your human final decision is submitted."}
                  </p>
                </div>
              </div>
              {ai && <StatusPill status={ai.source === "gemini" ? "verified" : "flagged"} label={ai.source || "evidence"} />}
            </div>

            {!humanLocked && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/[0.06] bg-black/20 p-3 font-mono uppercase tracking-[0.13em] text-[9px] text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" /> Human-first guard active
              </div>
            )}

            {humanLocked && ai && (
              <div className="mt-4 grid grid-cols-3 gap-2" aria-live="polite">
                <div className="rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
                  <div className="font-mono uppercase tracking-[0.1em] text-[8px] text-muted-foreground">Twin total</div>
                  <div className="mt-1 font-mono text-base text-accent tabular-nums">{ai.total_ai_mark}/{ai.max_total}</div>
                </div>
                <div className="rounded-xl border border-rejected/15 bg-rejected/[0.035] p-2.5">
                  <div className="font-mono uppercase tracking-[0.1em] text-[8px] text-muted-foreground">High risk</div>
                  <div className="mt-1 font-mono text-base text-rejected tabular-nums">{highRiskCount}</div>
                </div>
                <div className="rounded-xl border border-flagged/15 bg-flagged/[0.035] p-2.5">
                  <div className="font-mono uppercase tracking-[0.1em] text-[8px] text-muted-foreground">Focused</div>
                  <div className="mt-1 font-mono text-base text-flagged tabular-nums">{focusedCheckCount}</div>
                </div>
              </div>
            )}

            {humanLocked && !ai && (
              <button
                type="button"
                onClick={runAi}
                disabled={aiBusy}
                data-testid="run-ai-grade"
                className="mt-4 min-h-11 w-full flex items-center justify-center gap-2 rounded-xl bg-accent text-[#050505] font-mono uppercase tracking-[0.15em] text-[10px] py-2.5 hover:bg-white transition-colors disabled:opacity-50 disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                {aiBusy ? "Reading evidence…" : "Reveal Evidence Twin"}
              </button>
            )}
          </section>

          <section className="rounded-2xl glass p-4" aria-labelledby="question-marks-heading">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <div id="question-marks-heading" className="font-display text-lg">Question decisions</div>
                <p className="font-sans text-xs text-muted-foreground">AnswerMap first · human mark second · AI evidence after lock</p>
              </div>
              <StatusPill status={humanLocked ? "verified" : "flagged"} label={humanLocked ? "read only" : `${Object.keys(marks).length}/${scheme.length}`} />
            </div>

            <div className="space-y-2 xl:max-h-[560px] xl:overflow-y-auto xl:pr-1">
              {scheme.map((question) => {
                const mapping = answerByNo[question.q_no];
                const aiMark = aiByNo[question.q_no];
                const humanMark = marks[question.q_no];
                const risk = aiMark ? riskDetails(aiMark, humanMark, question.marks, mapping) : { score: 0, factors: [] };
                const tone = riskTone(risk.score);
                const citations = citationList(aiMark);
                const unableToRead = aiMark && (aiMark.reading_status === "unable_to_read" || aiMark.ai_mark === null);
                const regions = mapping?.regions || [];
                const pageNumbers = mapping?.page_nos || [...new Set(regions.map((region) => region.page_no).filter(Boolean))];

                return (
                  <article
                    key={question.q_no}
                    className={`rounded-xl border p-3 transition-colors ${aiMark ? `${tone.border} ${tone.bg}` : "border-white/[0.06] bg-white/[0.02]"}`}
                    data-testid={`q-row-${question.q_no}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono uppercase tracking-[0.15em] text-[10px]">{question.q_no} <span className="text-muted-foreground">/ {question.marks}</span></span>
                          {mapping?.continuation_detected && (
                            <span className={`rounded px-1.5 py-0.5 font-mono uppercase tracking-[0.1em] text-[8px] ${mapping.unexpected_continuation ? "bg-rejected/10 text-rejected" : "bg-accent/10 text-accent"}`}>
                              {mapping.unexpected_continuation ? "unexpected continuation" : "continued answer"}
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label={`AnswerMap pages for ${question.q_no}`}>
                          <Link2 className="h-3 w-3 text-accent" aria-hidden="true" />
                          {pageNumbers.length ? pageNumbers.map((pageNo) => (
                            <span key={pageNo} className="rounded-md border border-accent/15 bg-accent/[0.06] px-1.5 py-0.5 font-mono text-[8px] text-accent">PAGE {pageNo}</span>
                          )) : <span className="font-sans text-[10px] text-flagged">No verified page region</span>}
                          {regions[0] && <span className="font-sans text-[10px] text-muted-foreground">{pageRegionLabel(regions[0])}</span>}
                        </div>
                      </div>
                      <div className="shrink-0">
                        <label htmlFor={`mark-${question.q_no}`} className="sr-only">Human mark for {question.q_no}, maximum {question.marks}</label>
                        <input
                          id={`mark-${question.q_no}`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={question.marks}
                          value={humanMark ?? ""}
                          onChange={(event) => setMark(question.q_no, question.marks, event.target.value)}
                          disabled={humanLocked}
                          data-testid={`mark-${question.q_no}`}
                          className="min-h-11 w-20 rounded-lg bg-black/30 border border-white/[0.08] px-2 py-1 font-mono text-base text-right outline-none focus-visible:border-accent/50 focus-visible:ring-2 focus-visible:ring-accent/30 disabled:cursor-not-allowed disabled:border-verified/15 disabled:text-verified"
                        />
                      </div>
                    </div>

                    {aiMark && humanLocked && (
                      <div className="mt-3 border-t border-white/[0.06] pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {unableToRead ? <ShieldAlert className="h-4 w-4 text-flagged" aria-hidden="true" /> : <Bot className="h-4 w-4 text-accent" aria-hidden="true" />}
                            <span className={`font-mono text-[10px] ${unableToRead ? "text-flagged" : "text-accent"}`}>
                              {unableToRead ? "UNABLE TO READ" : `TWIN ${aiMark.ai_mark}/${aiMark.max_mark}`}
                            </span>
                            <span className="font-mono text-[9px] text-muted-foreground">{Math.round(Number(aiMark.confidence || 0) * 100)}% confidence</span>
                          </div>
                          <span className={`font-mono uppercase tracking-[0.12em] text-[9px] ${tone.text}`}>
                            {tone.label} · {risk.score}
                          </span>
                        </div>

                        <p className="mt-1.5 font-display-italic text-xs leading-relaxed text-muted-foreground">
                          {unableToRead ? aiMark.abstention_reason || "The evidence was not clear enough to produce a responsible score." : aiMark.justification}
                        </p>

                        {citations.length > 0 && (
                          <div className="mt-2 space-y-1.5" aria-label={`Evidence citations for ${question.q_no}`}>
                            {citations.slice(0, 3).map((citation, index) => (
                              <div key={`${citation.page_no}-${index}`} className="rounded-lg border border-accent/12 bg-black/20 p-2.5">
                                <div className="flex flex-wrap items-center gap-1.5 font-mono uppercase tracking-[0.1em] text-[8px] text-accent">
                                  <FileSearch className="h-3 w-3" aria-hidden="true" />
                                  {citation.page_no ? `Page ${citation.page_no}` : "Mapped page"}
                                  {citation.region && <span className="text-muted-foreground">· {typeof citation.region === "string" ? citation.region : pageRegionLabel(citation)}</span>}
                                </div>
                                <p className="mt-1 font-sans text-[10px] leading-relaxed text-foreground">{citation.visible_evidence || citation.evidence || "Visible evidence cited in the mapped region."}</p>
                                {citation.rubric_criterion && <p className="mt-1 font-sans text-[10px] leading-relaxed text-muted-foreground"><span className="text-accent">Rubric:</span> {citation.rubric_criterion}</p>}
                              </div>
                            ))}
                          </div>
                        )}

                        {!unableToRead && citations.length === 0 && (
                          <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-rejected/20 bg-rejected/5 p-2.5 text-rejected" role="alert">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <p className="font-sans text-[10px] leading-relaxed">No visible page-and-rubric citation was returned. This AI suggestion is excluded from automatic finalization.</p>
                          </div>
                        )}

                        {risk.factors.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5" aria-label={`Risk factors for ${question.q_no}`}>
                            {risk.factors.slice(0, 4).map((factor, index) => (
                              <span key={`${factor.label}-${index}`} title={factor.reason || factor.label} className={`rounded-md border px-1.5 py-1 font-mono uppercase tracking-[0.08em] text-[8px] ${tone.border} ${tone.text}`}>
                                {factor.label} +{factor.score}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl glass p-4" aria-label="Evaluation submission">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">Human aggregate</span>
                <div className="mt-1 font-mono text-[9px] text-muted-foreground">Locked to rubric {rubricVersionId}</div>
              </div>
              <span className="font-display text-2xl tabular-nums">{total} <span className="text-muted-foreground text-base">/ 80</span></span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[9px] text-muted-foreground">
              <div className={`flex items-center gap-1.5 rounded-lg border p-2 ${allViewed ? "border-verified/15 text-verified" : "border-white/[0.06]"}`}>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Viewed {pagesViewed.length}/{bundle.page_count} pages
              </div>
              <div className={`flex items-center gap-1.5 rounded-lg border p-2 ${allMarked ? "border-verified/15 text-verified" : "border-white/[0.06]"}`}>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {Object.values(marks).filter((value) => value !== "").length}/{scheme.length} marked
              </div>
            </div>

            {humanLocked ? (
              <div className="mt-3 rounded-xl border border-verified/20 bg-verified/5 p-3" role="status" aria-live="polite">
                <div className="flex items-center gap-2 font-mono uppercase tracking-[0.14em] text-[9px] text-verified">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Human decision locked
                </div>
                <p className="mt-1 font-sans text-xs leading-relaxed text-muted-foreground">AI evidence and moderation routing cannot modify this mark. {submissionResult ? `${submissionResult.moderation_cases_created ?? submissionResult.deviations_created ?? 0} case(s) routed.` : ""}</p>
                <button
                  type="button"
                  onClick={closeWorkspace}
                  className="mt-3 min-h-11 w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 font-mono uppercase tracking-[0.14em] text-[10px] transition-colors hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Return to evaluation queue
                </button>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => submit(false)}
                  disabled={submitting}
                  data-testid="save-draft"
                  className="min-h-11 flex-1 flex items-center justify-center gap-2 rounded-xl glass py-2.5 font-mono uppercase tracking-[0.15em] text-[10px] hover:bg-white/5 transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" /> Save draft
                </button>
                <button
                  type="button"
                  onClick={() => submit(true)}
                  disabled={submitting || !allMarked || !allViewed}
                  data-testid="submit-grading"
                  title={!allMarked ? "Mark every question first" : !allViewed ? "View all pages first" : "Lock the human final decision"}
                  className="min-h-11 flex-1 flex items-center justify-center gap-2 rounded-xl bg-accent text-[#050505] py-2.5 px-3 font-mono uppercase tracking-[0.15em] text-[10px] hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                  {submitting ? "Locking…" : "Lock human mark"}
                </button>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
