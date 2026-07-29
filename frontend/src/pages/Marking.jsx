import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  BadgeCheck,
  Bot,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  CircleEqual,
  Cpu,
  Eye,
  FileSearch,
  Fingerprint,
  Gavel,
  Inbox,
  Link2,
  Loader2,
  LockKeyhole,
  MapPinned,
  RefreshCw,
  Save,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import StatusPill from "../components/StatusPill";
import PageViewer from "../components/PageViewer";
import { Skeleton } from "../components/ui/skeleton";
import {
  adjudicateEvaluation,
  aiReadBundle,
  bundlePageImageUrl,
  fetchAnswerMap,
  fetchBundleDetail,
  fetchQueue,
  fetchScheme,
  normalizeDualReading,
  submitEvaluation,
} from "../lib/api";
import { toast } from "sonner";

const EASE = [0.16, 1, 0.3, 1];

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
  if (score >= 70) return { label: "High risk", text: "text-rejected", border: "border-rejected/35", bg: "bg-rejected/5", dot: "bg-rejected", status: "rejected" };
  if (score >= 40) return { label: "Focused check", text: "text-flagged", border: "border-flagged/35", bg: "bg-flagged/5", dot: "bg-flagged", status: "flagged" };
  return { label: "Low risk", text: "text-verified", border: "border-verified/20", bg: "bg-verified/[0.035]", dot: "bg-verified", status: "verified" };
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

function alternativeReadings(aiMark) {
  const raw = aiMark?.alternative_interpretations || aiMark?.alternatives || [];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((alt) => (
      typeof alt === "string"
        ? { text: alt, mark: undefined }
        : { text: alt.interpretation || alt.reading || alt.text || alt.description || "", mark: alt.mark ?? alt.ai_mark ?? alt.score }
    ))
    .filter((alt) => alt.text);
}

const TRIBUNAL_TONES = {
  agree: { label: "Agreement", className: "border-verified/25 bg-verified/[0.05] text-verified", dot: "bg-verified" },
  near: { label: "Near match", className: "border-accent/25 bg-accent/[0.05] text-accent", dot: "bg-accent" },
  conflict: { label: "Model collision", className: "border-rejected/30 bg-rejected/[0.06] text-rejected", dot: "bg-rejected" },
  abstain: { label: "Both abstained", className: "border-flagged/30 bg-flagged/[0.06] text-flagged", dot: "bg-flagged" },
};

function tribunalTone(status) {
  return TRIBUNAL_TONES[status] || TRIBUNAL_TONES.conflict;
}

function byQuestion(reader) {
  return Object.fromEntries((reader?.marks || []).map((mark) => [mark.q_no, mark]));
}

function ModelReadCard({ reader, mark, role, questionNo }) {
  const isChecker = role === "checker";
  const Icon = isChecker ? Cpu : Fingerprint;
  const citations = citationList(mark);
  const unable = !reader?.available || !mark || mark.reading_status === "unable_to_read" || mark.reading_status === "unavailable" || mark.ai_mark === null;
  const confidence = Math.round(Math.max(0, Math.min(1, Number(mark?.confidence || 0))) * 100);
  const title = isChecker ? "AI Checker" : "AI Verifier";

  return (
    <section
      className={`tribunal-model-card tribunal-model-card--${role} rounded-xl border p-3 ${isChecker ? "border-accent/20 bg-accent/[0.035]" : "border-white/[0.1] bg-black/25"}`}
      aria-label={`${title} reading for ${questionNo}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${isChecker ? "border-accent/25 bg-accent/10 text-accent" : "border-white/[0.12] bg-white/[0.04] text-foreground"}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="font-mono uppercase tracking-[0.16em] text-[9px] text-foreground">{title}</div>
            <div className="truncate font-mono text-[8px] text-muted-foreground">{reader?.model || "Independent reader"}</div>
          </div>
        </div>
        <span className={`metric-number shrink-0 font-mono text-sm tabular-nums ${unable ? "text-flagged" : isChecker ? "text-accent" : "text-foreground"}`}>
          {unable ? "ABSTAIN" : `${mark.ai_mark}/${mark.max_mark}`}
        </span>
      </div>

      {reader?.available && mark && (
        <>
          <div className="mt-3 flex items-center gap-2" aria-label={`${title} confidence ${confidence} percent`}>
            <span className="font-mono uppercase tracking-[0.12em] text-[8px] text-muted-foreground">Confidence</span>
            <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
              <div className={`h-full rounded-full ${isChecker ? "bg-accent" : "bg-foreground/70"}`} style={{ width: `${confidence}%` }} />
            </div>
            <span className="font-mono text-[8px] tabular-nums text-muted-foreground">{confidence}%</span>
          </div>
          <p className="mt-2 font-sans text-[10px] leading-relaxed text-muted-foreground">
            {unable ? (mark.abstention_reason || "The reader could not safely score this evidence.") : (mark.justification || "Independent rubric read completed.")}
          </p>
          {citations.slice(0, 2).map((citation, index) => (
            <div key={`${role}-${questionNo}-${index}`} className="mt-2 rounded-lg border border-white/[0.07] bg-black/25 p-2">
              <div className="flex items-center gap-1 font-mono uppercase tracking-[0.1em] text-[8px] text-accent">
                <FileSearch className="h-3 w-3" aria-hidden="true" />
                {citation.page_no ? `Page ${citation.page_no}` : "Mapped page"}
                {citation.region ? ` · ${typeof citation.region === "string" ? citation.region : pageRegionLabel(citation)}` : ""}
              </div>
              <p className="mt-1 font-sans text-[9px] leading-relaxed text-foreground/85">
                {citation.visible_evidence || citation.evidence || "Visible evidence in the mapped region."}
              </p>
              {citation.rubric_criterion && (
                <p className="mt-1 font-sans text-[9px] leading-relaxed text-muted-foreground"><span className="text-accent">Rubric:</span> {citation.rubric_criterion}</p>
              )}
            </div>
          ))}
        </>
      )}

      {!reader?.available && (
        <p className="mt-3 font-sans text-[10px] leading-relaxed text-flagged">
          This legacy result contains only one AI read. The evaluator must resolve it without a fabricated second opinion.
        </p>
      )}
    </section>
  );
}

/* Thin champagne progress beam with a DM Mono fraction — turns verified
   green the moment its requirement is complete. */
function ProgressBeam({ icon: Icon, label, value, max, complete }) {
  const safeMax = Math.max(Number(max) || 0, 0);
  const pct = safeMax > 0 ? Math.min(100, Math.round((Number(value) / safeMax) * 100)) : 0;
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className={`flex items-center gap-1.5 font-mono uppercase tracking-[0.14em] text-[9px] transition-colors duration-300 ${complete ? "text-verified" : "text-muted-foreground"}`}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
        </span>
        <span className={`font-mono text-[10px] tabular-nums ${complete ? "text-verified" : "text-foreground"}`}>
          {value}<span className="text-muted-foreground">/{safeMax}</span>
        </span>
      </div>
      <div
        className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-white/[0.06]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={Number(value)}
        aria-label={label}
      >
        <div
          className={`h-full rounded-full transition-[width,background-color] duration-500 ease-expo ${complete ? "bg-verified" : "bg-accent/80 shadow-[0_0_8px_rgba(230,192,117,0.35)]"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function AnswerMapSummary({ answerMap, schemeLength, loading }) {
  const items = answerMap?.items || [];
  const mapped = items.filter((item) => (item.page_nos || item.regions || []).length > 0).length;
  const continuations = items.filter((item) => item.continuation_detected).length;
  const unexpected = items.filter((item) => item.unexpected_continuation).length;
  const coverage = schemeLength > 0 ? Math.min(100, Math.round((mapped / schemeLength) * 100)) : 0;

  return (
    <section className="rounded-2xl glass p-4" aria-labelledby="answer-map-heading">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
            <MapPinned className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div id="answer-map-heading" className="font-display text-lg tracking-[-0.015em]">AnswerMap</div>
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

      {loading ? (
        <div className="mt-4 grid grid-cols-3 gap-2" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className="rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
              <Skeleton className="h-2 w-12" />
              <Skeleton className="mt-2 h-4 w-8" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-3 gap-2">
            {[
              ["Mapped", `${mapped}/${schemeLength}`],
              ["Continuations", continuations],
              ["Unexpected", unexpected],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-white/[0.06] bg-black/20 p-2.5 transition-colors duration-200 hover:border-white/[0.1]">
                <dt className="font-mono uppercase tracking-[0.1em] text-[8px] text-muted-foreground">{label}</dt>
                <dd className="metric-number mt-1 font-mono text-base tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3">
            <div className="text-label-mono flex items-center justify-between">
              <span>Coverage</span>
              <span className="tabular-nums text-foreground">{coverage}%</span>
            </div>
            <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
              <div
                className="h-full rounded-full bg-accent/70 transition-[width] duration-500 ease-expo"
                style={{ width: `${coverage}%` }}
              />
            </div>
          </div>
        </>
      )}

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
  const reduced = useReducedMotion();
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
  const [tribunalDecisions, setTribunalDecisions] = useState({});
  const [authorizationBusy, setAuthorizationBusy] = useState(false);
  const [authorizationReceipt, setAuthorizationReceipt] = useState(null);
  const [activeQ, setActiveQ] = useState(null);
  const markingStartedAt = useRef(Date.now());
  const questionRefs = useRef({});

  const rise = (delay = 0) => (
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.45, ease: EASE, delay },
        }
  );

  const rowRise = (index) => (
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 6 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.35, ease: EASE, delay: Math.min(index * 0.035, 0.3) },
        }
  );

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
      setAi(locked && detail.ai_reading?.revealed !== false ? normalizeDualReading(detail.ai_reading) : null);
      setPagesViewed(priorEvaluation.pages_viewed || []);
      setHumanLocked(locked);
      setSubmissionResult(null);
      setTribunalDecisions({});
      setAuthorizationReceipt(detail.adjudication_receipt || null);
      setAnswerMap(normalizeAnswerMap(detail.answer_map));
      setActiveQ(null);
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
    setTribunalDecisions({});
    setAuthorizationReceipt(null);
    setActiveQ(null);
  };

  const runAi = async () => {
    if (!humanLocked) {
      toast.error("Lock the human final mark before opening the Evidence Twin");
      return null;
    }
    setAiBusy(true);
    try {
      const response = normalizeDualReading(await aiReadBundle(bundle.bundle_id));
      if (response.revealed === false || !response.checker) {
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

  const checkerByNo = useMemo(() => byQuestion(ai?.checker), [ai]);
  const verifierByNo = useMemo(() => byQuestion(ai?.verifier), [ai]);
  const consensusRows = useMemo(() => ai?.consensus?.per_question || ai?.consensus?.marks || [], [ai]);
  const consensusByNo = useMemo(() => Object.fromEntries(consensusRows.map((row) => [row.q_no, row])), [consensusRows]);
  const aiByNo = checkerByNo;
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

  const jumpTo = (questionNo) => {
    setActiveQ(questionNo);
    const card = questionRefs.current[questionNo];
    if (card) {
      card.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
      const input = card.querySelector("input");
      if (input && !humanLocked) input.focus({ preventScroll: true });
    }
  };

  const total = Object.values(marks).reduce((sum, value) => sum + (Number(value) || 0), 0);
  const markedCount = Object.values(marks).filter((value) => value !== "").length;
  const maxTotal = scheme.reduce((sum, question) => sum + (Number(question.marks) || 0), 0) || 80;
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
  const requiredTribunalRows = consensusRows.filter((row) => row.requires_human_decision || row.status === "conflict" || row.status === "abstain");

  useEffect(() => {
    if (!ai || !scheme.length) return;
    setTribunalDecisions((current) => {
      if (Object.keys(current).length) return current;
      return Object.fromEntries(scheme.map((question) => {
        const consensus = consensusByNo[question.q_no];
        const required = Boolean(consensus?.requires_human_decision || consensus?.status === "conflict" || consensus?.status === "abstain");
        return [question.q_no, {
          official_mark: Number(marks[question.q_no] ?? 0),
          reason: "",
          resolved: !required,
        }];
      }));
    });
  }, [ai, consensusByNo, marks, scheme]);

  const decisionIsValid = (question) => {
    const decision = tribunalDecisions[question.q_no];
    if (!decision) return false;
    const officialMark = Number(decision.official_mark);
    const changed = officialMark !== Number(marks[question.q_no]);
    const consensus = consensusByNo[question.q_no];
    const required = Boolean(consensus?.requires_human_decision || consensus?.status === "conflict" || consensus?.status === "abstain");
    const reasonRequired = required || changed;
    return Number.isFinite(officialMark)
      && officialMark >= 0
      && officialMark <= Number(question.marks)
      && (!reasonRequired || Boolean(decision.reason?.trim()))
      && Boolean(decision.resolved);
  };

  const allTribunalResolved = Boolean(ai) && scheme.length > 0 && scheme.every(decisionIsValid);
  const resolvedTribunalCount = requiredTribunalRows.filter((row) => tribunalDecisions[row.q_no]?.resolved && tribunalDecisions[row.q_no]?.reason?.trim()).length;
  const officialTotal = scheme.reduce((sum, question) => sum + (Number(tribunalDecisions[question.q_no]?.official_mark) || 0), 0);

  const updateTribunalDecision = (qNo, patch) => {
    setTribunalDecisions((current) => ({
      ...current,
      [qNo]: {
        ...(current[qNo] || { official_mark: Number(marks[qNo] ?? 0), reason: "" }),
        ...patch,
        resolved: false,
      },
    }));
  };

  const resolveTribunalDecision = (question) => {
    const decision = tribunalDecisions[question.q_no];
    const officialMark = Number(decision?.official_mark);
    const changed = officialMark !== Number(marks[question.q_no]);
    const consensus = consensusByNo[question.q_no];
    const required = Boolean(consensus?.requires_human_decision || consensus?.status === "conflict" || consensus?.status === "abstain");
    if (!Number.isFinite(officialMark) || officialMark < 0 || officialMark > Number(question.marks)) {
      toast.error(`Enter a valid official mark for ${question.q_no}`);
      return;
    }
    if ((required || changed) && !decision?.reason?.trim()) {
      toast.error(`Record your reason for ${question.q_no}`);
      return;
    }
    setTribunalDecisions((current) => ({
      ...current,
      [question.q_no]: { ...current[question.q_no], resolved: true },
    }));
    toast.success(`${question.q_no} human decision confirmed`);
  };

  const authorizeUpload = async () => {
    if (!allTribunalResolved || authorizationReceipt) return;
    setAuthorizationBusy(true);
    try {
      const decisions = scheme.map((question) => {
        const decision = tribunalDecisions[question.q_no];
        return {
          q_no: question.q_no,
          official_mark: Number(decision.official_mark),
          reason: decision.reason?.trim() || "Human evaluator retained the independently locked mark after dual-read review.",
        };
      });
      const response = await adjudicateEvaluation(bundle.bundle_id, decisions, {
        evaluator_id: bundle?.evaluation?.evaluator_id || "EVAL-001",
        authorize_upload: true,
      });
      setAuthorizationReceipt(response.receipt || response);
      setBundle((current) => ({ ...current, authorized_for_upload: true, status: "upload_authorized" }));
      toast.success("Official marks authorized · immutable upload receipt created");
    } catch (error) {
      toast.error(error?.response?.data?.detail || error?.message || "Could not authorize the official marks");
    } finally {
      setAuthorizationBusy(false);
    }
  };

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
      const elapsedSeconds = Math.max(1, Math.round((Date.now() - markingStartedAt.current) / 1000));
      const perQuestionSeconds = Math.max(1, Math.round(elapsedSeconds / Math.max(scheme.length, 1)));
      const options = {
        rubric_version_id: rubricVersionId,
        human_locked: final,
        evaluator_id: "EVAL-001",
        marking_seconds: Object.fromEntries(scheme.map((question) => [question.q_no, perQuestionSeconds])),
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
            evaluator_id: "EVAL-001",
          },
        }));
        toast.success("Human mark locked · opening the independent Evidence Twin");
        loadQueue();
        setAiBusy(true);
        try {
          const reading = normalizeDualReading(await aiReadBundle(bundle.bundle_id));
          if (reading?.revealed !== false && reading?.checker) {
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
              className="pressable min-h-11 inline-flex items-center gap-2 rounded-full glass px-5 py-2.5 font-mono uppercase tracking-[0.15em] text-[10px] transition-all duration-200 ease-expo hover:bg-white/5 hover:border-accent/30 disabled:cursor-wait disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              {queueBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />} {queueBusy ? "Syncing…" : "Sync queue"}
            </button>
          )}
        />
        <ScanBeam />

        <motion.section
          {...rise(0)}
          className="relative overflow-hidden rounded-2xl border border-accent/15 bg-accent/[0.035] p-4 sm:p-5"
          aria-label="Human-first evaluation protocol"
        >
          <span className="absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-accent/50 to-transparent" aria-hidden="true" />
          <div className="flex items-start gap-3">
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <div>
              <div className="font-mono uppercase tracking-[0.16em] text-[9px] text-accent">Anchoring protection is active</div>
              <p className="mt-1.5 max-w-3xl font-sans text-xs leading-relaxed text-muted-foreground">No evaluator can see an AI score, rationale, or confidence before submitting their independent human decision. AI can route review but cannot change marks.</p>
            </div>
          </div>
        </motion.section>

        <motion.div {...rise(0.06)} className="rounded-2xl glass overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="border-b border-white/[0.06] bg-white/[0.015]">
                  {[
                    ["Candidate", "text-left"],
                    ["Subject", "text-left"],
                    ["Pages", "text-right"],
                    ["Ingested", "text-left"],
                    ["ScriptDNA", "text-left"],
                    ["", "text-right"],
                  ].map(([heading, align], index) => (
                    <th key={heading || `actions-${index}`} scope="col" className={`${align} font-mono font-normal uppercase tracking-[0.2em] text-[10px] text-muted-foreground px-5 py-3.5`}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {queueBusy && queue.length === 0 && Array.from({ length: 4 }).map((_, index) => (
                  <tr key={`queue-skeleton-${index}`} className="border-b border-white/[0.03]" aria-hidden="true">
                    <td className="px-5 py-4"><Skeleton className="h-3.5 w-24" /></td>
                    <td className="px-5 py-4"><Skeleton className="h-3.5 w-28" /></td>
                    <td className="px-5 py-4"><Skeleton className="ml-auto h-3.5 w-8" /></td>
                    <td className="px-5 py-4"><Skeleton className="h-3.5 w-14" /></td>
                    <td className="px-5 py-4"><Skeleton className="h-5 w-20 rounded-full" /></td>
                    <td className="px-5 py-4"><Skeleton className="ml-auto h-9 w-28 rounded-full" /></td>
                  </tr>
                ))}
                {!queueBusy && queue.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-16">
                      <div className="mx-auto max-w-sm text-center">
                        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-accent/15 bg-accent/[0.06] text-accent">
                          <Inbox className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <p className="mt-4 font-display-italic text-xl text-foreground">The queue is clear.</p>
                        <p className="mt-2 font-mono uppercase tracking-[0.16em] text-[9px] leading-relaxed text-muted-foreground">
                          Operators add verified booklets from <span className="text-accent">Scan Intelligence</span>
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
                {queue.map((item, index) => {
                  const manifestStatus = item.manifest_status || item.manifest?.status || "verified";
                  const blocked = manifestStatus === "blocked";
                  return (
                    <motion.tr
                      key={item.bundle_id}
                      {...rowRise(index)}
                      className="border-b border-white/[0.03] transition-colors duration-200 hover:bg-white/[0.04]"
                      data-testid={`queue-row-${item.bundle_id}`}
                    >
                      <td className="px-5 py-4 font-mono text-xs">{item.candidate_code}</td>
                      <td className="px-5 py-4 font-sans text-sm text-muted-foreground">{item.subject}</td>
                      <td className="px-5 py-4 text-right font-mono text-sm tabular-nums">{item.page_count}</td>
                      <td className="px-5 py-4 font-mono text-xs text-muted-foreground">{fmtDate(item.ingested_at)}</td>
                      <td className="px-5 py-4"><StatusPill status={blocked ? "rejected" : manifestStatus === "verified" ? "verified" : "flagged"} label={manifestStatus} /></td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => open(item)}
                          disabled={blocked || Boolean(openingId)}
                          title={blocked ? "Resolve ScriptDNA blockers before evaluation" : "Open blind evaluation workspace"}
                          data-testid={`grade-${item.bundle_id}`}
                          className="pressable min-h-11 rounded-full bg-accent text-[#050505] font-mono uppercase tracking-[0.15em] text-[10px] px-4 py-2 transition-all duration-200 ease-expo hover:bg-white hover:shadow-glow-gold disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          {openingId === item.bundle_id ? (
                            <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Opening…</span>
                          ) : blocked ? "Manifest blocked" : "Mark booklet"}
                        </button>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </motion.div>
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
      <ScanBeam />

      <div className="grid xl:grid-cols-[minmax(0,1.15fr)_minmax(380px,0.85fr)] gap-6">
        <motion.div {...rise(0)}>
          <PageViewer
            title={bundle.candidate_code}
            pageCount={bundle.page_count}
            getImageUrl={(pageNo) => bundlePageImageUrl(bundle.bundle_id, pageNo)}
            onBack={closeWorkspace}
            onViewedChange={(viewedNow) => setPagesViewed((current) => [...new Set([...current, ...viewedNow])])}
          />
        </motion.div>

        <aside className="space-y-4" aria-label="Evaluation controls">
          <motion.section {...rise(0.05)} className="rounded-2xl glass p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">Candidate</div>
                <div className="metric-number font-mono text-sm mt-1 break-all">{bundle.candidate_code}</div>
                <div className="font-sans text-sm text-muted-foreground">{bundle.subject}</div>
              </div>
              <StatusPill status={humanLocked ? "verified" : "flagged"} label={humanLocked ? "mark locked" : "marking"} />
            </div>
          </motion.section>

          <motion.div {...rise(0.1)}>
            <AnswerMapSummary answerMap={answerMap} schemeLength={scheme.length} loading={mapBusy} />
          </motion.div>

          <motion.section
            {...rise(0.15)}
            className={`tribunal-shell relative overflow-hidden rounded-2xl p-4 transition-colors duration-500 ${humanLocked ? "glass-strong" : "border border-accent/20 bg-accent/[0.035]"}`}
            data-testid="ai-second-reader"
            aria-labelledby="evidence-twin-heading"
          >
            <div className="pointer-events-none absolute right-3 top-0 font-display text-[72px] leading-none text-white/[0.025]" aria-hidden="true">02</div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition-colors duration-500 ${humanLocked ? "border-verified/25 bg-verified/10 text-verified" : "border-accent/25 bg-accent/10 text-accent"}`}>
                  {humanLocked ? <Scale className="h-4 w-4" aria-hidden="true" /> : <LockKeyhole className="h-4 w-4" aria-hidden="true" />}
                </span>
                <div>
                  <div className="font-mono uppercase tracking-[0.18em] text-[8px] text-accent">Two reads · one human decision</div>
                  <div id="evidence-twin-heading" className="font-display text-xl tracking-[-0.02em]">Dual-Model Tribunal</div>
                  <p className="mt-0.5 font-sans text-xs leading-relaxed text-muted-foreground">
                    {humanLocked ? "Checker and Verifier read independently. Collisions are decided only by the evaluator." : "Both AI readers stay sealed until your independent human marks are locked."}
                  </p>
                </div>
              </div>
              {ai && <StatusPill status={requiredTribunalRows.length ? "flagged" : "verified"} label={requiredTribunalRows.length ? `${requiredTribunalRows.length} human calls` : "aligned"} />}
            </div>

            {!humanLocked && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/[0.06] bg-black/20 p-3 font-mono uppercase tracking-[0.13em] text-[9px] text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" /> Human-first guard active
              </div>
            )}

            {humanLocked && ai && (
              <div className="tribunal-summary mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-live="polite">
                {[
                  ["Checker", `${ai.checker?.total_ai_mark ?? 0}/${ai.max_total}`, "text-accent"],
                  ["Verifier", ai.verifier?.available ? `${ai.verifier.total_ai_mark ?? 0}/${ai.max_total}` : "N/A", "text-foreground"],
                  ["Collisions", (ai.consensus?.status_counts?.conflict || 0) + (ai.consensus?.status_counts?.abstain || 0), "text-rejected"],
                  ["Human resolved", `${resolvedTribunalCount}/${requiredTribunalRows.length}`, "text-verified"],
                ].map(([label, value, tone]) => (
                  <div key={label} className="rounded-xl border border-white/[0.07] bg-black/25 p-2.5">
                    <div className="font-mono uppercase tracking-[0.11em] text-[8px] text-muted-foreground">{label}</div>
                    <div className={`metric-number mt-1 font-mono text-base tabular-nums ${tone}`}>{value}</div>
                  </div>
                ))}
              </div>
            )}

            {humanLocked && !ai && (
              <button
                type="button"
                onClick={runAi}
                disabled={aiBusy}
                data-testid="run-ai-grade"
                className="pressable mt-4 min-h-11 w-full flex items-center justify-center gap-2 rounded-xl bg-accent text-[#050505] font-mono uppercase tracking-[0.15em] text-[10px] py-2.5 transition-all duration-200 ease-expo hover:bg-white hover:shadow-glow-gold disabled:opacity-50 disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                {aiBusy ? "Reading evidence…" : "Reveal Evidence Twin"}
              </button>
            )}
          </motion.section>

          <motion.section {...rise(0.2)} className="rounded-2xl glass p-4" aria-labelledby="question-marks-heading">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <div id="question-marks-heading" className="font-display text-lg tracking-[-0.015em]">Question decisions</div>
                <p className="font-sans text-xs text-muted-foreground">AnswerMap first · human mark second · AI evidence after lock</p>
              </div>
              <StatusPill status={humanLocked ? "verified" : "flagged"} label={humanLocked ? "read only" : `${markedCount}/${scheme.length}`} />
            </div>

            {scheme.length > 0 && (
              <nav aria-label="Question navigator" className="mb-3 flex flex-wrap gap-1.5 border-b border-white/[0.05] pb-3">
                {scheme.map((question) => {
                  const answered = marks[question.q_no] !== undefined && marks[question.q_no] !== "";
                  const navAiMark = aiByNo[question.q_no];
                  const navTone = navAiMark && humanLocked
                    ? riskTone(riskDetails(navAiMark, marks[question.q_no], question.marks, answerByNo[question.q_no]).score)
                    : null;
                  const current = activeQ === question.q_no;
                  const dotClass = navTone ? navTone.dot : answered ? "bg-verified" : "bg-white/25";
                  return (
                    <button
                      key={question.q_no}
                      type="button"
                      onClick={() => jumpTo(question.q_no)}
                      data-testid={`qnav-${question.q_no}`}
                      aria-current={current ? "true" : undefined}
                      aria-label={`Go to question ${question.q_no}${answered ? `, marked ${marks[question.q_no]} of ${question.marks}` : ", unmarked"}`}
                      className={`pressable inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] transition-all duration-200 ease-expo ${
                        current
                          ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_10px_-4px_rgba(230,192,117,0.6)]"
                          : "border-white/[0.07] bg-white/[0.02] text-muted-foreground hover:border-accent/30 hover:text-foreground"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
                      {question.q_no}
                      <span className="metric-number text-[8px] tabular-nums opacity-70">{answered ? `${marks[question.q_no]}/${question.marks}` : `–/${question.marks}`}</span>
                    </button>
                  );
                })}
              </nav>
            )}

            <div className="space-y-2 xl:max-h-[560px] xl:overflow-y-auto xl:pr-1">
              {scheme.map((question, questionIndex) => {
                const mapping = answerByNo[question.q_no];
                const checkerMark = checkerByNo[question.q_no];
                const verifierMark = verifierByNo[question.q_no];
                const consensus = consensusByNo[question.q_no];
                const aiMark = checkerMark;
                const humanMark = marks[question.q_no];
                const tribunalDecision = tribunalDecisions[question.q_no];
                const statusTone = tribunalTone(consensus?.status);
                const humanDecisionRequired = Boolean(consensus?.requires_human_decision || consensus?.status === "conflict" || consensus?.status === "abstain");
                const officialChanged = Number(tribunalDecision?.official_mark) !== Number(humanMark);
                const decisionReasonRequired = humanDecisionRequired || officialChanged;
                const risk = aiMark ? riskDetails(aiMark, humanMark, question.marks, mapping) : { score: 0, factors: [] };
                const tone = riskTone(risk.score);
                const citations = citationList(aiMark);
                const alts = alternativeReadings(aiMark);
                const unableToRead = aiMark && (aiMark.reading_status === "unable_to_read" || aiMark.ai_mark === null);
                const confidencePct = Math.max(0, Math.min(100, Math.round(Number(aiMark?.confidence || 0) * 100)));
                const regions = mapping?.regions || [];
                const pageNumbers = mapping?.page_nos || [...new Set(regions.map((region) => region.page_no).filter(Boolean))];
                const isActive = activeQ === question.q_no;

                return (
                  <article
                    key={question.q_no}
                    ref={(el) => { questionRefs.current[question.q_no] = el; }}
                    className={`rounded-xl border p-3 transition-all duration-300 ${aiMark && humanLocked ? `${tone.border} ${tone.bg}` : "border-white/[0.06] bg-white/[0.02] hover:border-white/[0.1]"} ${isActive ? "ring-1 ring-accent/30" : ""}`}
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
                          onFocus={() => setActiveQ(question.q_no)}
                          disabled={humanLocked}
                          data-testid={`mark-${question.q_no}`}
                          className="metric-number min-h-11 w-20 rounded-lg border border-white/[0.08] bg-black/30 px-2.5 py-1 text-right font-mono text-base tabular-nums outline-none transition-all duration-200 ease-expo hover:border-white/[0.16] focus-visible:border-accent/60 focus-visible:bg-black/40 focus-visible:ring-2 focus-visible:ring-accent/25 disabled:cursor-not-allowed disabled:border-verified/15 disabled:text-verified"
                        />
                      </div>
                    </div>

                    {humanLocked && ai && (
                      <motion.div
                        {...(reduced ? {} : {
                          initial: { opacity: 0, y: 8 },
                          animate: { opacity: 1, y: 0 },
                          transition: { duration: 0.3, ease: EASE, delay: Math.min(questionIndex * 0.04, 0.24) },
                        })}
                        className="tribunal-question mt-3 border-t border-white/[0.07] pt-3"
                        data-collision={consensus?.status ? consensus.status.toUpperCase() : ""}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono uppercase tracking-[0.12em] text-[8px] ${statusTone.className}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${statusTone.dot}`} aria-hidden="true" />
                            {statusTone.label}
                            {consensus?.gap !== null && consensus?.gap !== undefined ? ` · gap ${consensus.gap}` : ""}
                          </span>
                          <span className="font-mono uppercase tracking-[0.12em] text-[8px] text-muted-foreground">
                            AI is advisory · evaluator is final
                          </span>
                        </div>

                        <section className="tribunal-human-authority mt-3 rounded-xl border border-verified/25 bg-verified/[0.045] p-3" aria-label={`Human official decision for ${question.q_no}`}>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-start gap-2">
                              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-verified/25 bg-verified/10 text-verified">
                                <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              <div>
                                <div className="font-mono uppercase tracking-[0.16em] text-[9px] text-verified">Human authority</div>
                                <p className="mt-1 font-sans text-[10px] leading-relaxed text-muted-foreground">
                                  Locked first: <span className="font-mono text-foreground">{humanMark}/{question.marks}</span>. Choose the official upload mark after reviewing both reads.
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <label htmlFor={`official-${question.q_no}`} className="font-mono uppercase tracking-[0.12em] text-[8px] text-muted-foreground">Official</label>
                              <input
                                id={`official-${question.q_no}`}
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={question.marks}
                                value={tribunalDecision?.official_mark ?? humanMark ?? ""}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  if (value === "") updateTribunalDecision(question.q_no, { official_mark: "" });
                                  else {
                                    const numeric = Number(value);
                                    if (Number.isFinite(numeric)) updateTribunalDecision(question.q_no, { official_mark: Math.max(0, Math.min(numeric, question.marks)) });
                                  }
                                }}
                                disabled={Boolean(authorizationReceipt)}
                                data-testid={`official-mark-${question.q_no}`}
                                className="metric-number min-h-11 w-20 rounded-lg border border-verified/25 bg-black/35 px-2 text-right font-mono text-base tabular-nums text-verified outline-none focus-visible:ring-2 focus-visible:ring-verified/30 disabled:opacity-60"
                              />
                            </div>
                          </div>

                          {(decisionReasonRequired || tribunalDecision?.reason) && (
                            <div className="mt-3">
                              <label htmlFor={`decision-reason-${question.q_no}`} className="font-mono uppercase tracking-[0.13em] text-[8px] text-muted-foreground">
                                Decision reason {decisionReasonRequired ? "· required" : "· optional"}
                              </label>
                              <textarea
                                id={`decision-reason-${question.q_no}`}
                                rows={2}
                                value={tribunalDecision?.reason || ""}
                                onChange={(event) => updateTribunalDecision(question.q_no, { reason: event.target.value })}
                                disabled={Boolean(authorizationReceipt)}
                                placeholder={humanDecisionRequired ? "Explain which evidence and rubric criterion determined the official mark." : "Explain why the locked human mark changed."}
                                data-testid={`decision-reason-${question.q_no}`}
                                className="mt-1.5 w-full resize-y rounded-lg border border-white/[0.1] bg-black/30 p-2.5 font-sans text-xs leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:border-accent/40 focus-visible:ring-2 focus-visible:ring-accent/20 disabled:opacity-60"
                              />
                            </div>
                          )}

                          {!authorizationReceipt && (!tribunalDecision?.resolved || decisionReasonRequired) && (
                            <button
                              type="button"
                              onClick={() => resolveTribunalDecision(question)}
                              className={`pressable mt-3 min-h-10 w-full rounded-lg border px-3 font-mono uppercase tracking-[0.13em] text-[9px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                                tribunalDecision?.resolved
                                  ? "border-verified/25 bg-verified/10 text-verified"
                                  : "border-accent/25 bg-accent/10 text-accent hover:bg-accent/15"
                              }`}
                              data-testid={`confirm-official-${question.q_no}`}
                            >
                              {tribunalDecision?.resolved ? "Human decision confirmed" : "Confirm human decision"}
                            </button>
                          )}
                        </section>

                        <div className="tribunal-model-grid relative mt-3 grid gap-2 sm:grid-cols-2">
                          <ModelReadCard reader={ai.checker} mark={checkerMark} role="checker" questionNo={question.q_no} />
                          <span className="tribunal-collision pointer-events-none absolute left-1/2 top-4 z-10 hidden -translate-x-1/2 rounded-full border border-white/[0.1] bg-[#090909] p-1.5 text-muted-foreground sm:grid" aria-hidden="true">
                            {consensus?.status === "agree" ? <CircleEqual className="h-3 w-3 text-verified" /> : <Scale className="h-3 w-3" />}
                          </span>
                          <ModelReadCard reader={ai.verifier} mark={verifierMark} role="verifier" questionNo={question.q_no} />
                        </div>

                        {consensus?.reason && (
                          <p className={`mt-2 rounded-lg border px-2.5 py-2 font-sans text-[10px] leading-relaxed ${statusTone.className}`}>
                            {consensus.reason}
                          </p>
                        )}
                      </motion.div>
                    )}

                    {aiMark && humanLocked && !ai?.checker && (
                      <motion.div
                        {...(reduced ? {} : {
                          initial: { opacity: 0, y: 8 },
                          animate: { opacity: 1, y: 0 },
                          transition: { duration: 0.3, ease: EASE, delay: Math.min(questionIndex * 0.04, 0.24) },
                        })}
                        className="mt-3 border-t border-white/[0.06] pt-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {unableToRead ? <ShieldAlert className="h-4 w-4 text-flagged" aria-hidden="true" /> : <Bot className="h-4 w-4 text-accent" aria-hidden="true" />}
                            <span className={`metric-number font-mono text-[10px] tabular-nums ${unableToRead ? "text-flagged" : "text-accent"}`}>
                              {unableToRead ? "ABSTAINED" : `TWIN ${aiMark.ai_mark}/${aiMark.max_mark}`}
                            </span>
                          </div>
                          <span className={`font-mono uppercase tracking-[0.12em] text-[9px] ${tone.text}`}>
                            {tone.label} · {risk.score}
                          </span>
                        </div>

                        {!unableToRead && (
                          <div className="mt-2 flex items-center gap-2.5" aria-label={`Evidence Twin confidence for ${question.q_no}: ${confidencePct} percent`}>
                            <span className="font-mono uppercase tracking-[0.14em] text-[8px] text-muted-foreground">Confidence</span>
                            <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
                              <motion.div
                                className="h-full rounded-full bg-accent/80"
                                {...(reduced
                                  ? { style: { width: `${confidencePct}%` } }
                                  : {
                                      initial: { width: 0 },
                                      animate: { width: `${confidencePct}%` },
                                      transition: { duration: 0.6, ease: EASE, delay: 0.15 },
                                    })}
                              />
                            </div>
                            <span className="metric-number font-mono text-[9px] tabular-nums text-accent">{confidencePct}%</span>
                          </div>
                        )}

                        {unableToRead ? (
                          <div className="mt-2 rounded-lg border border-flagged/20 bg-flagged/[0.04] p-2.5">
                            <div className="flex items-center gap-1.5 font-mono uppercase tracking-[0.13em] text-[8px] text-flagged">
                              <ShieldAlert className="h-3 w-3" aria-hidden="true" /> Unable to read · no score forced
                            </div>
                            <p className="mt-1.5 font-display-italic text-xs leading-relaxed text-foreground/85">
                              {aiMark.abstention_reason || "The evidence was not clear enough to produce a responsible score."}
                            </p>
                            <p className="mt-1 font-sans text-[10px] leading-relaxed text-muted-foreground">Abstention is the honest outcome here — the human mark stands alone.</p>
                          </div>
                        ) : (
                          <p className="mt-2 font-display-italic text-xs leading-relaxed text-muted-foreground">{aiMark.justification}</p>
                        )}

                        {citations.length > 0 && (
                          <div className="mt-2 space-y-1.5" aria-label={`Evidence citations for ${question.q_no}`}>
                            {citations.slice(0, 3).map((citation, index) => (
                              <div key={`${citation.page_no}-${index}`} className="rounded-lg border border-accent/[0.12] bg-black/25 p-2.5 transition-colors duration-200 hover:border-accent/25">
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

                        {alts.length > 0 && (
                          <details className="group mt-2 overflow-hidden rounded-lg border border-white/[0.06] bg-black/20" data-testid={`alt-readings-${question.q_no}`}>
                            <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-2 px-2.5 py-2 font-mono uppercase tracking-[0.12em] text-[8px] text-muted-foreground transition-colors duration-200 hover:text-foreground">
                              <span className="flex items-center gap-1.5"><Eye className="h-3 w-3" aria-hidden="true" /> Alternative readings · {alts.length}</span>
                              <ChevronDown className="h-3 w-3 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
                            </summary>
                            <div className="space-y-1.5 border-t border-white/[0.05] px-2.5 py-2">
                              {alts.map((alt, index) => (
                                <div key={index} className="flex items-start justify-between gap-2">
                                  <p className="font-sans text-[10px] leading-relaxed text-muted-foreground">{alt.text}</p>
                                  {alt.mark !== undefined && alt.mark !== null && (
                                    <span className="metric-number shrink-0 font-mono text-[9px] tabular-nums text-accent">{alt.mark}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </details>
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
                      </motion.div>
                    )}
                  </article>
                );
              })}
            </div>
          </motion.section>

          {humanLocked && ai && (
            <motion.section
              {...rise(0.23)}
              className={`tribunal-authorization relative overflow-hidden rounded-2xl border p-4 ${
                authorizationReceipt
                  ? "border-verified/30 bg-verified/[0.055]"
                  : allTribunalResolved
                    ? "border-accent/30 bg-accent/[0.05]"
                    : "border-rejected/25 bg-rejected/[0.045]"
              }`}
              aria-labelledby="upload-authorization-heading"
              data-testid="upload-authorization"
            >
              <div className="pointer-events-none absolute -right-1 -top-2 font-display text-[82px] leading-none text-white/[0.025]" aria-hidden="true">03</div>
              <div className="relative">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
                      authorizationReceipt
                        ? "border-verified/30 bg-verified/10 text-verified"
                        : "border-accent/25 bg-accent/10 text-accent"
                    }`}>
                      {authorizationReceipt
                        ? <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                        : <Gavel className="h-4 w-4" aria-hidden="true" />}
                    </span>
                    <div>
                      <div className="font-mono uppercase tracking-[0.18em] text-[8px] text-accent">Evaluator upload gate</div>
                      <h3 id="upload-authorization-heading" className="font-display text-xl tracking-[-0.02em]">
                        {authorizationReceipt ? "Official marks authorized" : "Human authority checkpoint"}
                      </h3>
                      <p className="mt-1 font-sans text-xs leading-relaxed text-muted-foreground">
                        {authorizationReceipt
                          ? "The original human marks and the final official marks are preserved in a tamper-evident receipt."
                          : "AI cannot upload a score. Resolve every collision, then explicitly authorize the official result."}
                      </p>
                    </div>
                  </div>
                  <span className={`metric-number shrink-0 font-display text-2xl tabular-nums ${authorizationReceipt ? "text-verified" : "text-accent"}`}>
                    {officialTotal}<span className="text-sm text-muted-foreground">/{maxTotal}</span>
                  </span>
                </div>

                {authorizationReceipt ? (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl border border-verified/20 bg-black/20 p-3">
                      <div className="font-mono uppercase tracking-[0.13em] text-[8px] text-muted-foreground">Immutable receipt</div>
                      <div className="mt-1 break-all font-mono text-[10px] text-verified">
                        {authorizationReceipt.receipt_id || authorizationReceipt.audit_event_id || "Receipt recorded"}
                      </div>
                    </div>
                    <div className="rounded-xl border border-verified/20 bg-black/20 p-3">
                      <div className="font-mono uppercase tracking-[0.13em] text-[8px] text-muted-foreground">Evidence state</div>
                      <div className="mt-1 flex items-center gap-1.5 font-mono uppercase tracking-[0.1em] text-[9px] text-verified">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Human marks preserved
                      </div>
                    </div>
                    {authorizationReceipt.receipt_hash && (
                      <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3 sm:col-span-2">
                        <div className="font-mono uppercase tracking-[0.13em] text-[8px] text-muted-foreground">Receipt fingerprint</div>
                        <div className="mt-1 break-all font-mono text-[9px] text-foreground/80">{authorizationReceipt.receipt_hash}</div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="mt-4 flex items-center justify-between gap-3 font-mono uppercase tracking-[0.12em] text-[9px]">
                      <span className={allTribunalResolved ? "text-verified" : "text-rejected"}>
                        {requiredTribunalRows.length
                          ? `${resolvedTribunalCount}/${requiredTribunalRows.length} required human calls resolved`
                          : "No model collisions · evaluator confirmation still required"}
                      </span>
                      <span className="text-muted-foreground">AI auto-upload: off</span>
                    </div>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ${allTribunalResolved ? "bg-verified" : "bg-rejected"}`}
                        style={{
                          width: requiredTribunalRows.length
                            ? `${Math.round((resolvedTribunalCount / requiredTribunalRows.length) * 100)}%`
                            : "100%",
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={authorizeUpload}
                      disabled={!allTribunalResolved || authorizationBusy}
                      className="pressable mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 font-mono uppercase tracking-[0.16em] text-[10px] text-[#050505] transition-all duration-200 hover:bg-white hover:shadow-glow-gold disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      data-testid="authorize-official-marks"
                    >
                      {authorizationBusy
                        ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
                      {authorizationBusy ? "Creating immutable receipt…" : "Authorize official marks for upload"}
                    </button>
                  </>
                )}
              </div>
            </motion.section>
          )}

          <motion.section {...rise(0.25)} className="relative overflow-hidden rounded-2xl glass p-4" aria-label="Evaluation submission">
            <div className="glow-champagne absolute inset-x-0 -top-8 h-24 opacity-60" aria-hidden="true" />
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">Human aggregate</span>
                  <div className="mt-1 font-mono text-[9px] text-muted-foreground">Locked to rubric {rubricVersionId}</div>
                </div>
                <span className="metric-number font-display text-3xl tabular-nums leading-none">{total} <span className="text-muted-foreground text-base">/ {maxTotal}</span></span>
              </div>

              <div className="mt-4 space-y-3" data-testid="submit-progress">
                <ProgressBeam icon={Eye} label="Pages viewed" value={pagesViewed.length} max={bundle.page_count} complete={allViewed} />
                <ProgressBeam icon={CheckCircle2} label="Questions marked" value={markedCount} max={scheme.length} complete={allMarked} />
              </div>

              {humanLocked ? (
                <div className="mt-4 rounded-xl border border-verified/20 bg-verified/5 p-3" role="status" aria-live="polite">
                  <div className="flex items-center gap-2 font-mono uppercase tracking-[0.14em] text-[9px] text-verified">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Human decision locked
                  </div>
                  <p className="mt-1 font-sans text-xs leading-relaxed text-muted-foreground">AI evidence and moderation routing cannot modify this mark. {submissionResult ? `${submissionResult.moderation_cases_created ?? submissionResult.deviations_created ?? 0} case(s) routed.` : ""}</p>
                  <button
                    type="button"
                    onClick={closeWorkspace}
                    className="pressable mt-3 min-h-11 w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 font-mono uppercase tracking-[0.14em] text-[10px] transition-all duration-200 ease-expo hover:border-accent/30 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    Return to evaluation queue
                  </button>
                </div>
              ) : (
                <>
                  {(!allMarked || !allViewed) ? (
                    <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/[0.06] bg-black/20 p-2.5" data-testid="submit-gate-note">
                      <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                      <p className="font-mono uppercase tracking-[0.12em] text-[9px] leading-relaxed text-muted-foreground">
                        Final lock opens after{" "}
                        {[
                          !allViewed && `${Math.max(bundle.page_count - pagesViewed.length, 0)} more page${bundle.page_count - pagesViewed.length === 1 ? "" : "s"} viewed`,
                          !allMarked && `${Math.max(scheme.length - markedCount, 0)} more question${scheme.length - markedCount === 1 ? "" : "s"} marked`,
                        ].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4 flex items-start gap-2 rounded-xl border border-verified/15 bg-verified/[0.04] p-2.5" data-testid="submit-gate-note">
                      <CheckCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-verified" aria-hidden="true" />
                      <p className="font-mono uppercase tracking-[0.12em] text-[9px] leading-relaxed text-verified">
                        Every page viewed · every question marked · ready to lock
                      </p>
                    </div>
                  )}

                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => submit(false)}
                      disabled={submitting}
                      data-testid="save-draft"
                      className="pressable min-h-11 flex-1 flex items-center justify-center gap-2 rounded-xl glass py-2.5 font-mono uppercase tracking-[0.15em] text-[10px] transition-all duration-200 ease-expo hover:bg-white/5 hover:border-accent/30 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" /> Save draft
                    </button>
                    <button
                      type="button"
                      onClick={() => submit(true)}
                      disabled={submitting || !allMarked || !allViewed}
                      data-testid="submit-grading"
                      title={!allMarked ? "Mark every question first" : !allViewed ? "View all pages first" : "Lock the human final decision"}
                      className="pressable min-h-11 flex-1 flex items-center justify-center gap-2 rounded-xl bg-accent text-[#050505] py-2.5 px-3 font-mono uppercase tracking-[0.15em] text-[10px] transition-all duration-200 ease-expo hover:bg-white hover:shadow-glow-gold disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                      {submitting ? "Locking…" : "Lock human mark"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </motion.section>
        </aside>
      </div>
    </div>
  );
}
