import axios from "axios";

const BACKEND = process.env.REACT_APP_BACKEND_URL;
const BASE = BACKEND ? `${BACKEND}/api/v1` : "/api/v1";
const DEMO_MODE = !BACKEND;

const client = axios.create({ baseURL: BASE });

const DEMO_STATE_KEY = "drishti_osm_demo_state_v3";

const DEMO_SCHEME = [
  { q_no: "Q01", marks: 10, criterion: "Identify and explain the relevant management principle." },
  { q_no: "Q06", marks: 10, criterion: "Apply the stated principle to the business situation." },
  { q_no: "Q12", marks: 10, criterion: "Explain three features with a linked conclusion." },
  { q_no: "Q18", marks: 15, criterion: "Analyse the case and justify the recommended action." },
  { q_no: "Q23", marks: 15, criterion: "Evaluate delegation, authority and accountability." },
  { q_no: "Q28", marks: 20, criterion: "Build a reasoned response using the case evidence." },
];

function demoHash(seed) {
  let value = 2166136261;
  for (const character of String(seed)) {
    value ^= character.charCodeAt(0);
    value = Math.imul(value, 16777619);
  }
  const chunk = (value >>> 0).toString(16).padStart(8, "0");
  return `${chunk}${chunk.split("").reverse().join("")}${chunk}${chunk.split("").reverse().join("")}`;
}

function escapeSvg(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function demoPageImageDataUrl(candidate, pageNo, flagged = false) {
  const safeCandidate = escapeSvg(candidate || "ANONYMOUS SCRIPT");
  const qNo = DEMO_SCHEME[Math.min(DEMO_SCHEME.length - 1, Math.max(0, Number(pageNo) - 1))]?.q_no || "Q01";
  const blur = flagged ? '<rect width="900" height="1200" fill="#d8d2c5" opacity=".62"/><text x="450" y="620" text-anchor="middle" fill="#8f2f2f" font-size="34" font-family="monospace" font-weight="700">LOW SHARPNESS · RESCAN REQUIRED</text>' : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
    <rect width="900" height="1200" fill="#f3efe5"/><rect x="42" y="34" width="816" height="1128" rx="4" fill="#fbf8ef" stroke="#8e846f" stroke-width="2"/>
    <rect x="70" y="64" width="760" height="90" fill="#ece4d3" stroke="#8e846f"/><text x="94" y="100" fill="#29251f" font-size="22" font-family="monospace" font-weight="700">CBSE · CLASS XII · BUSINESS STUDIES</text>
    <text x="94" y="132" fill="#5d5548" font-size="17" font-family="monospace">${safeCandidate} · PAGE ${String(pageNo).padStart(2, "0")} · SET BST/3/1</text>
    <line x1="72" x2="828" y1="196" y2="196" stroke="#c6baa2" stroke-width="2"/><text x="82" y="238" fill="#2d2923" font-size="24" font-family="Georgia,serif" font-weight="700">${qNo}. Candidate response</text>
    <g stroke="#d7cebd" stroke-width="1">${Array.from({ length: 22 }, (_, index) => `<line x1="82" x2="818" y1="${286 + index * 37}" y2="${286 + index * 37}"/>`).join("")}</g>
    <g fill="#253a5e" font-size="22" font-family="Georgia,serif" font-style="italic" transform="rotate(-.45 450 600)">
      <text x="98" y="278">Management creates a clear relationship between authority</text><text x="98" y="315">and responsibility. In the given situation, delegation allows</text><text x="98" y="352">the team to decide quickly while accountability remains visible.</text>
      <text x="98" y="426">The principle is effective because:</text><text x="122" y="465">1. authority is matched to the assigned responsibility;</text><text x="122" y="502">2. reporting relationships remain clear; and</text><text x="122" y="539">3. the manager can review outcomes against the plan.</text>
      <text x="98" y="632">Therefore the decision supports coordination and control.</text>
    </g>
    <rect x="610" y="1012" width="205" height="92" fill="none" stroke="#8e846f"/><text x="626" y="1044" fill="#5d5548" font-size="14" font-family="monospace">SCRIPT DNA</text><text x="626" y="1073" fill="#29251f" font-size="15" font-family="monospace">${demoHash(`${candidate}-${pageNo}`).slice(0, 16)}</text>
    ${blur}
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function demoAnswerMap() {
  return {
    status: "verified", source: "demo_seed", _demo: true,
    items: [
      { q_no: "Q01", page_nos: [1], pages: [1], regions: [{ page_no: 1, source: "upper answer region", bbox: [82, 220, 818, 500] }], continuation_detected: false, unexpected_continuation: false, confidence: 0.99 },
      { q_no: "Q06", page_nos: [2], pages: [2], regions: [{ page_no: 2, source: "middle answer region", bbox: [82, 360, 818, 700] }], continuation_detected: false, unexpected_continuation: false, confidence: 0.98 },
      { q_no: "Q12", page_nos: [3], pages: [3], regions: [{ page_no: 3, source: "answer beneath Q13 heading", bbox: [82, 250, 818, 650] }], continuation_detected: false, unexpected_continuation: false, blank_classification: "answer_detected", confidence: 0.91 },
      { q_no: "Q18", page_nos: [3, 4], pages: [3, 4], regions: [{ page_no: 3, source: "lower answer region" }, { page_no: 4, source: "continued at page top" }], continuation_detected: true, unexpected_continuation: false, confidence: 0.96 },
      { q_no: "Q23", page_nos: [5, 6], pages: [5, 6], regions: [{ page_no: 5, source: "main response" }, { page_no: 6, source: "supplementary continuation" }], continuation_detected: true, unexpected_continuation: true, confidence: 0.84 },
      { q_no: "Q28", page_nos: [6], pages: [6], regions: [{ page_no: 6, source: "lower supplementary region" }], continuation_detected: false, unexpected_continuation: false, confidence: 0.63 },
    ],
  };
}

function demoAiReading() {
  const checkerMarks = [
    { q_no: "Q01", ai_mark: 8, max_mark: 10, confidence: 0.96, reading_status: "scored", justification: "The response identifies the principle and explains the relationship accurately.", evidence_citations: [{ page_no: 1, region: "upper answer region", visible_evidence: "Authority is matched to the assigned responsibility.", rubric_criterion: "Identify and explain the relevant management principle." }], risk_components: [{ label: "Low residual uncertainty", contribution: 5, reason: "Evidence is clear and directly aligned." }], risk_score: 5 },
    { q_no: "Q06", ai_mark: 7, max_mark: 10, confidence: 0.91, reading_status: "scored", justification: "Application is relevant but one consequence is only implied.", evidence_citations: [{ page_no: 2, region: "middle answer region", visible_evidence: "The team can decide quickly while accountability remains visible.", rubric_criterion: "Apply the stated principle to the business situation." }], risk_components: [{ label: "Partial criterion", contribution: 18, reason: "One application link needs human judgement." }], risk_score: 18 },
    { q_no: "Q12", ai_mark: 8, max_mark: 10, confidence: 0.88, reading_status: "scored", justification: "Three correct features are present under the adjacent question heading.", evidence_citations: [{ page_no: 3, region: "answer beneath Q13 heading", visible_evidence: "Three numbered features with a concluding relationship.", rubric_criterion: "Explain three features with a linked conclusion." }], risk_components: [{ label: "AnswerMap mismatch", contribution: 48, reason: "The response is written beneath the adjacent question heading." }, { label: "Blank-answer conflict", contribution: 22, reason: "A zero or blank classification would be unsafe." }], risk_score: 70 },
    { q_no: "Q18", ai_mark: 12, max_mark: 15, confidence: 0.89, reading_status: "scored", justification: "The analysis is supported across two verified page regions.", evidence_citations: [{ page_no: 3, region: "lower answer region", visible_evidence: "Relevant case evidence and proposed action.", rubric_criterion: "Analyse the case." }, { page_no: 4, region: "continued at page top", visible_evidence: "Justification links action to coordination and control.", rubric_criterion: "Justify the recommended action." }], risk_components: [{ label: "Cross-page continuation", contribution: 24, reason: "Evidence spans two pages." }], risk_score: 24 },
    { q_no: "Q23", ai_mark: 13, max_mark: 15, confidence: 0.78, reading_status: "scored", justification: "The accepted equivalent phrase appears on a supplementary page.", evidence_citations: [{ page_no: 5, region: "main response", visible_evidence: "Authority is passed to the subordinate.", rubric_criterion: "Explain delegation." }, { page_no: 6, region: "supplementary continuation", visible_evidence: "Accountability remains with the superior.", rubric_criterion: "Relate authority and accountability." }], risk_components: [{ label: "Unexpected continuation", contribution: 32, reason: "Evidence continues onto a supplementary region." }, { label: "Rubric ambiguity", contribution: 28, reason: "Equivalent phrasing depends on rubric v3 clarification." }], risk_score: 60 },
    { q_no: "Q28", ai_mark: null, max_mark: 20, confidence: 0.42, reading_status: "unable_to_read", abstention_reason: "The final response contains overwritten handwriting that cannot be read responsibly.", justification: "Evidence Twin abstained instead of guessing.", evidence_citations: [], risk_components: [{ label: "Reading uncertainty", contribution: 42, reason: "Overwritten handwriting obscures key evidence." }, { label: "Human review required", contribution: 32, reason: "No AI score is permitted below the reading threshold." }], risk_score: 74, needs_human_review: true },
  ];
  const verifierAdjustments = {
    Q01: { ai_mark: 8, confidence: 0.94, justification: "The principle and its authority-responsibility relationship are both explicitly supported." },
    Q06: { ai_mark: 8, confidence: 0.86, justification: "The application and its operational consequence are sufficiently linked for eight marks." },
    Q12: {
      ai_mark: 5,
      confidence: 0.76,
      justification: "Only two features can be assigned confidently because the adjacent heading makes the third feature ambiguous.",
      risk_components: [{ label: "Question identity conflict", contribution: 62, reason: "The response sits beneath a neighbouring question heading." }],
      risk_score: 62,
      needs_human_review: true,
    },
    Q18: { ai_mark: 11, confidence: 0.84, justification: "The action is justified, but one case link is implicit rather than demonstrated." },
    Q23: {
      ai_mark: 9,
      confidence: 0.71,
      justification: "The supplementary phrase supports delegation, but the retained-accountability criterion is not fully explicit.",
      risk_components: [{ label: "Rubric interpretation conflict", contribution: 68, reason: "The accepted equivalent phrase can support two defensible readings." }],
      risk_score: 68,
      needs_human_review: true,
    },
    Q28: {
      ai_mark: null,
      confidence: 0.36,
      reading_status: "unable_to_read",
      abstention_reason: "The verifier independently found the overwritten conclusion unreadable.",
      justification: "Verification abstained rather than infer missing evidence.",
      needs_human_review: true,
    },
  };
  const verifierMarks = checkerMarks.map((mark) => ({
    ...mark,
    ...verifierAdjustments[mark.q_no],
  }));
  return normalizeDualReading({
    source: "deterministic-dual-read",
    revealed: true,
    checker: {
      role: "checker",
      model: "Drishti Checker · seeded",
      vendor: "offline",
      marks: checkerMarks,
    },
    verifier: {
      role: "verifier",
      model: "Drishti Verifier · seeded",
      vendor: "offline",
      marks: verifierMarks,
    },
    max_total: 80,
    completed_at: new Date().toISOString(),
    _demo: true,
  });
}

function markArray(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).map(([qNo, mark]) => (
    typeof mark === "object" && mark !== null ? { q_no: qNo, ...mark } : { q_no: qNo, ai_mark: mark }
  ));
}

function normalizeConfidence(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(1, numeric > 1 ? numeric / 100 : numeric));
}

function normalizeModelRead(raw, role, fallbackMarks = []) {
  const source = raw && typeof raw === "object" ? raw : {};
  const rawMarks = markArray(source.marks || source.per_question || source.results || fallbackMarks);
  const marks = rawMarks.map((mark, index) => {
    const value = mark.ai_mark ?? mark.mark ?? mark.score ?? mark.recommended_mark ?? mark.awarded_mark ?? null;
    const numericValue = value === null || value === undefined || value === "" ? null : Number(value);
    const readingStatus = mark.reading_status || mark.read_status || (
      numericValue === null ? (mark.status === "unavailable" ? "unavailable" : "unable_to_read") : "scored"
    );
    return {
      ...mark,
      q_no: mark.q_no || mark.question || mark.question_no || `Q${String(index + 1).padStart(2, "0")}`,
      ai_mark: Number.isFinite(numericValue) ? numericValue : null,
      max_mark: Number(mark.max_mark ?? mark.maximum_mark ?? mark.max_score ?? 0),
      confidence: normalizeConfidence(mark.confidence ?? mark.confidence_score ?? mark.probability),
      reading_status: readingStatus,
      evidence_citations: mark.evidence_citations || mark.citations || [],
    };
  });
  const total = source.total_ai_mark ?? source.total_mark ?? source.total ?? marks.reduce((sum, mark) => sum + (Number(mark.ai_mark) || 0), 0);
  return {
    ...source,
    role: source.role || source.model_role || role,
    model: source.model || source.model_name || (role === "checker" ? "AI Checker" : "AI Verifier"),
    vendor: source.vendor || source.provider || source.source,
    available: source.available !== false && marks.length > 0,
    total_ai_mark: Number(total) || 0,
    marks,
  };
}

function deriveConsensus(checker, verifier, maxTotal) {
  const checkerByNo = Object.fromEntries(checker.marks.map((mark) => [mark.q_no, mark]));
  const verifierByNo = Object.fromEntries(verifier.marks.map((mark) => [mark.q_no, mark]));
  const qNos = [...new Set([...Object.keys(checkerByNo), ...Object.keys(verifierByNo)])];
  const perQuestion = qNos.map((qNo) => {
    const checkerMark = checkerByNo[qNo];
    const verifierMark = verifierByNo[qNo];
    const checkerValue = checkerMark?.ai_mark;
    const verifierValue = verifierMark?.ai_mark;
    const oneUnavailable = !checkerMark || !verifierMark || checkerValue === null || verifierValue === null;
    const bothUnavailable = (checkerValue === null || checkerValue === undefined) && (verifierValue === null || verifierValue === undefined);
    const gap = oneUnavailable ? null : Math.abs(Number(checkerValue) - Number(verifierValue));
    const status = bothUnavailable ? "abstain" : oneUnavailable ? "conflict" : gap === 0 ? "agree" : gap <= 1 ? "near" : "conflict";
    return {
      q_no: qNo,
      checker_mark: checkerValue ?? null,
      verifier_mark: verifierValue ?? null,
      gap,
      status,
      requires_human_decision: status === "conflict" || status === "abstain",
      reason: status === "agree"
        ? "Both independent reads reached the same mark."
        : status === "near"
          ? "The independent reads are within one mark."
          : status === "abstain"
            ? "Neither model could read the evidence responsibly."
            : "The independent reads disagree or one model abstained.",
    };
  });
  const statusCounts = perQuestion.reduce((counts, row) => ({ ...counts, [row.status]: (counts[row.status] || 0) + 1 }), {
    agree: 0, near: 0, conflict: 0, abstain: 0,
  });
  const unresolvedQuestions = perQuestion.filter((row) => row.requires_human_decision).map((row) => row.q_no);
  return {
    marks: perQuestion,
    per_question: perQuestion,
    status_counts: statusCounts,
    unresolved_questions: unresolvedQuestions,
    verdict: unresolvedQuestions.length ? "human_adjudication_required" : "reads_aligned",
    max_total: Number(maxTotal) || 0,
  };
}

/**
 * Normalizes both the current dual-reader contract and the former single
 * Evidence Twin response. A legacy reading is retained as the Checker while
 * the unavailable Verifier is represented honestly instead of duplicating an
 * AI opinion and calling it independent.
 */
export function normalizeDualReading(raw) {
  if (!raw || raw.revealed === false) {
    return { ...(raw || {}), revealed: false, marks: [], checker: null, verifier: null, consensus: null };
  }
  const legacyMarks = markArray(raw.marks || raw.per_question || raw.results);
  const checker = normalizeModelRead(raw.checker || raw.primary || raw.reader_one || raw, "checker", legacyMarks);
  const hasVerifier = Boolean(raw.verifier || raw.secondary || raw.reader_two);
  const verifier = hasVerifier
    ? normalizeModelRead(raw.verifier || raw.secondary || raw.reader_two, "verifier")
    : normalizeModelRead({ role: "verifier", model: "Verifier unavailable", available: false, marks: [] }, "verifier");
  const maxTotal = Number(raw.max_total ?? raw.maximum_total ?? Math.max(
    checker.marks.reduce((sum, mark) => sum + (Number(mark.max_mark) || 0), 0),
    verifier.marks.reduce((sum, mark) => sum + (Number(mark.max_mark) || 0), 0),
  ));

  const checkerByNo = Object.fromEntries(checker.marks.map((mark) => [mark.q_no, mark]));
  const verifierByNo = Object.fromEntries(verifier.marks.map((mark) => [mark.q_no, mark]));
  const suppliedRows = markArray(raw.consensus?.per_question || raw.consensus?.marks || raw.consensus?.items);
  let consensus;
  if (suppliedRows.length) {
    const perQuestion = suppliedRows.map((row) => {
      const qNo = row.q_no || row.question || row.question_no;
      const checkerValue = row.checker_mark ?? row.primary_mark ?? checkerByNo[qNo]?.ai_mark ?? null;
      const verifierValue = row.verifier_mark ?? row.secondary_mark ?? verifierByNo[qNo]?.ai_mark ?? null;
      const gapValue = row.gap ?? (
        checkerValue === null || verifierValue === null ? null : Math.abs(Number(checkerValue) - Number(verifierValue))
      );
      const status = String(row.status || row.verdict || (
        checkerValue === null && verifierValue === null ? "abstain"
          : checkerValue === null || verifierValue === null ? "conflict"
            : Number(gapValue) === 0 ? "agree" : Number(gapValue) <= 1 ? "near" : "conflict"
      )).toLowerCase();
      return {
        ...row,
        q_no: qNo,
        checker_mark: checkerValue,
        verifier_mark: verifierValue,
        gap: gapValue,
        status,
        requires_human_decision: row.requires_human_decision ?? (status === "conflict" || status === "abstain"),
      };
    });
    const derived = deriveConsensus(checker, verifier, maxTotal);
    const statusCounts = perQuestion.reduce((counts, row) => ({ ...counts, [row.status]: (counts[row.status] || 0) + 1 }), {
      agree: 0, near: 0, conflict: 0, abstain: 0,
    });
    consensus = {
      ...derived,
      ...(raw.consensus || {}),
      marks: perQuestion,
      per_question: perQuestion,
      status_counts: raw.consensus?.status_counts || statusCounts,
      unresolved_questions: raw.consensus?.unresolved_questions || perQuestion.filter((row) => row.requires_human_decision).map((row) => row.q_no),
    };
  } else if (hasVerifier) {
    consensus = deriveConsensus(checker, verifier, maxTotal);
  } else {
    const perQuestion = checker.marks.map((mark) => ({
      q_no: mark.q_no,
      checker_mark: mark.ai_mark,
      verifier_mark: null,
      gap: null,
      status: mark.ai_mark === null ? "abstain" : "conflict",
      requires_human_decision: true,
      reason: "This legacy response contains one AI read; an independent verifier was not available.",
    }));
    consensus = {
      marks: perQuestion,
      per_question: perQuestion,
      status_counts: {
        agree: 0,
        near: 0,
        conflict: perQuestion.filter((row) => row.status === "conflict").length,
        abstain: perQuestion.filter((row) => row.status === "abstain").length,
      },
      unresolved_questions: perQuestion.map((row) => row.q_no),
      verdict: "second_read_unavailable",
      max_total: maxTotal,
    };
  }

  return {
    ...raw,
    revealed: true,
    protocol: raw.protocol || "independent_dual_read",
    checker,
    verifier,
    consensus,
    marks: checker.marks,
    total_ai_mark: checker.total_ai_mark,
    max_total: maxTotal,
  };
}

function demoBundle(bundleId, candidateCode, pageCount = 6) {
  return {
    bundle_id: bundleId, candidate_code: candidateCode, subject: "Business Studies", page_count: pageCount,
    ingested_at: "2026-07-21T08:42:00+05:30", status: "ready", manifest_status: "verified",
    rubric_version_id: "BST-2026-v3", answer_map: demoAnswerMap(), evaluation: {}, ai_reading: { revealed: false }, _demo: true,
  };
}

function initialDemoState() {
  const bundles = {
    "DL12-BST-09482": demoBundle("DL12-BST-09482", "DL12-BST-09482", 6),
    "RJ04-BST-12773": demoBundle("RJ04-BST-12773", "RJ04-BST-12773", 6),
  };
  return {
    jobs: {},
    bundles,
    queue: Object.values(bundles).map(({ bundle_id, candidate_code, subject, page_count, ingested_at, status, manifest_status }) => ({ bundle_id, candidate_code, subject, page_count, ingested_at, status, manifest_status, _demo: true })),
    upload_sequence: 1,
  };
}

function loadDemoState() {
  if (typeof localStorage === "undefined") return initialDemoState();
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_STATE_KEY));
    return saved?.bundles && saved?.queue ? saved : initialDemoState();
  } catch {
    return initialDemoState();
  }
}

let demoState = loadDemoState();

function saveDemoState() {
  if (typeof localStorage !== "undefined") localStorage.setItem(DEMO_STATE_KEY, JSON.stringify(demoState));
}

export const TOKEN_KEY = "drishti_token";
export const USER_KEY = "drishti_user";

client.interceptors.request.use((config) => {
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

export function uploadUrl(path) {
  return `${BASE}${path}`;
}

// ---- auth ----
export async function login(role) {
  if (DEMO_MODE) {
    const names = {
      scan_operator: "Kavita Rao",
      evaluator: "Arun Sharma",
      moderator: "Meera Nair",
      admin: "National Control Admin",
      candidate: "Riya Sen",
    };
    const data = { token: `demo-${role}`, user: { name: names[role] || "Drishti User", role } };
    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    return data;
  }
  const { data } = await client.post("/auth/login", { role });
  localStorage.setItem(TOKEN_KEY, data.token);
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
  return data;
}
export function getCurrentUser() {
  try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; }
}
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}
export function isAuthed() {
  return !!localStorage.getItem(TOKEN_KEY);
}

// ---- dashboard / queue / stats ----
export async function fetchStats() {
  if (DEMO_MODE) return demoDashboardStats();
  try {
    return (await client.get("/stats")).data;
  } catch (error) {
    if (canFallback(error)) return demoDashboardStats();
    throw error;
  }
}
export async function fetchQueue() {
  if (DEMO_MODE) return JSON.parse(JSON.stringify(demoState.queue.filter((item) => !demoState.bundles[item.bundle_id]?.evaluation?.human_locked)));
  return (await client.get("/queue")).data.items;
}
export async function fetchScheme() {
  if (DEMO_MODE) return { scheme: JSON.parse(JSON.stringify(DEMO_SCHEME)), rubric_version_id: "BST-2026-v3", version_id: "BST-2026-v3", _demo: true };
  return (await client.get("/scheme")).data;
}
export async function fetchDevices() { return (await client.get("/devices")).data.items; }
export async function fetchAiConfig() {
  const fallback = {
    configured: false, checker_configured: false, verifier_configured: false,
    provider: "deterministic_demo", checker_model: "gemini-3.6-flash",
    verifier_model: "gemini-3.1-pro-preview", verifier_provider: "gemini",
    verifier_independence: "blind_different_model_same_vendor",
    consensus_enabled: true, thinking_level: "high",
    media_resolution: "high", structured_output: true,
    calibration_pack: {
      status: "ready", method: "official_source_few_shot_calibration",
      source_count: 6, official_model_answer_source_count: 3,
      official_model_answer_years: [2023, 2024, 2025],
      prompt_example_count: 10, held_out_case_count: 6,
      accuracy_status: "not_run", fine_tuned: false,
    },
    examiner_profile: {
      board: "CBSE", class_level: "Class XII", subject: "Business Studies",
      profile_version: "2026.3", calibration_anchor_count: 9,
      verifier_role: "Subject Head (HOD)",
      verifier_practice_standard_years: 40,
      verifier_is_role_calibration: true,
      human_final_authority: true,
    },
  };
  if (DEMO_MODE) return fallback;
  try { return (await client.get("/ai/config")).data; }
  catch (error) {
    if (canFallback(error)) return fallback;
    throw error;
  }
}

// ---- bundle / marking ----
export async function fetchBundleDetail(id) {
  if (DEMO_MODE) {
    const bundle = demoState.bundles[id] || demoBundle(id, id, 6);
    const detail = JSON.parse(JSON.stringify({
      ...bundle,
      ai_reading: bundle.evaluation?.human_locked ? (bundle.ai_reading?.revealed ? bundle.ai_reading : demoAiReading()) : { revealed: false },
    }));
    if (detail.ai_reading?.revealed) detail.ai_reading = normalizeDualReading(detail.ai_reading);
    return detail;
  }
  const detail = (await client.get(`/bundle/${id}`)).data;
  if (detail.ai_reading?.revealed !== false && (detail.ai_reading?.marks || detail.ai_reading?.checker)) {
    detail.ai_reading = normalizeDualReading(detail.ai_reading);
  }
  return detail;
}
export function bundlePageImageUrl(id, pageNo) {
  if (DEMO_MODE) return demoPageImageDataUrl(demoState.bundles[id]?.candidate_code || id, pageNo, false);
  return `${BASE}/bundle/${id}/page/${pageNo}/image`;
}
export async function aiReadBundle(id) {
  if (DEMO_MODE) {
    const bundle = demoState.bundles[id];
    if (!bundle?.evaluation?.human_locked) return { revealed: false, marks: [], source: "human-first-guard", _demo: true };
    const reading = demoAiReading();
    demoState.bundles[id] = { ...bundle, ai_reading: reading };
    saveDemoState();
    return JSON.parse(JSON.stringify(reading));
  }
  return normalizeDualReading((await client.post(`/ai-read/${id}`)).data);
}
export async function submitEvaluation(id, marks, pagesViewed, final, options = {}) {
  const payload = { marks, pages_viewed: pagesViewed, final, ...options };
  if (DEMO_MODE) {
    const bundle = demoState.bundles[id] || demoBundle(id, id, Math.max(1, pagesViewed.length));
    bundle.evaluation = {
      ...(bundle.evaluation || {}),
      marks: { ...marks }, pages_viewed: [...pagesViewed], final: Boolean(final),
      human_locked: Boolean(options.human_locked ?? final),
      rubric_version_id: options.rubric_version_id || bundle.rubric_version_id || "BST-2026-v3",
      marking_seconds: Number(options.marking_seconds || 0), updated_at: new Date().toISOString(),
    };
    demoState.bundles[id] = bundle;
    saveDemoState();
    return {
      bundle_id: id, saved: true, final: Boolean(final), human_locked: bundle.evaluation.human_locked,
      rubric_version_id: bundle.evaluation.rubric_version_id,
      moderation_cases_created: final ? 2 : 0, deviations_created: final ? 2 : 0,
      audit_receipt: `EVAL-${demoHash(`${id}-${Date.now()}`).slice(0, 12)}`, _demo: true,
    };
  }
  return (await client.post(`/evaluate/${id}`, payload)).data;
}

export async function adjudicateEvaluation(id, decisions, options = {}) {
  const decisionList = Array.isArray(decisions)
    ? decisions
    : Object.entries(decisions || {}).map(([qNo, decision]) => ({
      q_no: qNo,
      ...(typeof decision === "object" && decision !== null ? decision : { official_mark: decision }),
    }));
  const payload = {
    evaluator_id: options.evaluator_id || "EVAL-001",
    decisions: decisionList.map((decision) => ({
      q_no: decision.q_no || decision.question,
      official_mark: Number(decision.official_mark ?? decision.mark),
      reason: String(decision.reason || "").trim(),
    })),
    authorize_upload: options.authorize_upload !== false,
  };

  if (DEMO_MODE) {
    const bundle = demoState.bundles[id];
    if (!bundle?.evaluation?.human_locked) throw new Error("Lock the independent human evaluation before adjudication.");
    const reading = normalizeDualReading(bundle.ai_reading?.revealed ? bundle.ai_reading : demoAiReading());
    const consensusByNo = Object.fromEntries((reading.consensus?.per_question || []).map((row) => [row.q_no, row]));
    const schemeByNo = Object.fromEntries(DEMO_SCHEME.map((question) => [question.q_no, question]));
    const suppliedByNo = Object.fromEntries(payload.decisions.map((decision) => [decision.q_no, decision]));
    const officialMarks = {};
    for (const question of DEMO_SCHEME) {
      const qNo = question.q_no;
      const humanMark = Number(bundle.evaluation.marks?.[qNo]);
      const decision = suppliedByNo[qNo];
      const officialMark = Number(decision?.official_mark ?? humanMark);
      const changed = officialMark !== humanMark;
      const requiresHumanDecision = Boolean(consensusByNo[qNo]?.requires_human_decision);
      if (!Number.isFinite(officialMark) || officialMark < 0 || officialMark > Number(schemeByNo[qNo]?.marks || 0)) {
        throw new Error(`Official mark for ${qNo} is outside the permitted range.`);
      }
      if ((changed || requiresHumanDecision) && !decision?.reason?.trim()) {
        throw new Error(`A reason is required for ${qNo}.`);
      }
      officialMarks[qNo] = officialMark;
    }
    const receipt = {
      receipt_id: `UPLOAD-${demoHash(`${id}-${Date.now()}`).slice(0, 12)}`,
      bundle_id: id,
      official_marks: officialMarks,
      official_total: Object.values(officialMarks).reduce((sum, mark) => sum + Number(mark || 0), 0),
      human_marks_preserved: true,
      decisions: payload.decisions,
      authorized_at: new Date().toISOString(),
      audit_event_id: `AUD-${demoHash(`${id}-adjudication`).slice(0, 10)}`,
    };
    bundle.authorized_for_upload = true;
    bundle.status = "upload_authorized";
    bundle.official_result = { marks: officialMarks, total: receipt.official_total };
    bundle.adjudication_receipt = receipt;
    bundle.ai_reading = reading;
    demoState.bundles[id] = bundle;
    saveDemoState();
    return { ok: true, authorized_for_upload: true, receipt, _demo: true };
  }
  return (await client.post(`/evaluations/${id}/adjudicate`, payload)).data;
}

// ---- deviations / audit ----
export async function fetchDeviations(status = "open") {
  return (await client.get(`/deviations`, { params: { status } })).data.items;
}
export async function approveDeviation(id) { return (await client.post(`/deviations/${id}/approve`)).data; }
export async function reevaluateDeviation(id) { return (await client.post(`/deviations/${id}/reevaluate`)).data; }
export async function fetchAudit(id) { return (await client.get(`/audit/${id}`)).data; }

// ---- pdf pipeline ----
export async function uploadPdf(file, candidate, subject) {
  if (DEMO_MODE) {
    const sequence = Number(demoState.upload_sequence || 1);
    const jobId = `DEMO-SCAN-${String(sequence).padStart(3, "0")}`;
    const candidateCode = candidate || `CAND-${String(sequence).padStart(4, "0")}`;
    const pageCount = 8;
    const pages = Array.from({ length: pageCount }, (_, index) => {
      const pageNo = index + 1;
      const flagged = pageNo === 3;
      return {
        page_no: pageNo,
        thumb_url: demoPageImageDataUrl(candidateCode, pageNo, flagged),
        verdict: flagged ? "blurry" : "verified",
        blur_score: flagged ? 41.8 : 218 + pageNo * 7,
        needs_fix: flagged,
        fixed: false,
        reason: flagged ? "Sharpness is below the safe evaluation threshold; upload a clearer page image." : null,
        sha256: `sha256:${demoHash(`${jobId}-page-${pageNo}-r1`)}`,
        perceptual_hash: demoHash(`${candidateCode}-${pageNo}`).slice(0, 16),
      };
    });
    const issues = [{ issue_id: `${jobId}-ISS-003`, type: "scan_quality", page_no: 3, severity: "blocking", status: "open", blocking: true, message: "Page 3 is too soft for reliable handwriting review." }];
    const manifestPages = pages.map((page) => ({
      page_no: page.page_no,
      page_id: `SDNA-${jobId}-P${String(page.page_no).padStart(3, "0")}`,
      page_type: page.page_no === 1 ? "cover_page" : page.page_no === pageCount ? "supplementary_sheet" : "main_answer_page",
      sha256: page.sha256, perceptual_hash: page.perceptual_hash, quality: page.verdict,
      revision_count: 1,
      revisions: [{ revision_no: 1, reason: "Original intake scan", sha256: page.sha256 }],
    }));
    const manifest = {
      manifest_id: `MANIFEST-${jobId}`, source_id: jobId, candidate_code: candidateCode,
      expected_page_count: pageCount, observed_page_count: pageCount, status: "blocked",
      verification_source: "deterministic_demo", blocking_issue_count: 1, issues, pages: manifestPages,
      verified_at: new Date().toISOString(), _demo: true,
    };
    const job = { job_id: jobId, candidate_code: candidateCode, subject, original_name: file?.name || "demo-answer-book.pdf", total_pages: pageCount, status: "processing", pages, manifest, script_manifest: manifest, _demo: true };
    demoState.jobs[jobId] = job;
    demoState.upload_sequence = sequence + 1;
    saveDemoState();
    return JSON.parse(JSON.stringify(job));
  }
  const fd = new FormData();
  fd.append("file", file);
  fd.append("candidate", candidate);
  fd.append("subject", subject);
  return (await client.post("/pdf/upload", fd, { headers: { "Content-Type": "multipart/form-data" } })).data;
}
export async function getPdfJob(jobId) {
  if (DEMO_MODE) return JSON.parse(JSON.stringify(demoState.jobs[jobId] || {}));
  return (await client.get(`/pdf/${jobId}`)).data;
}
export async function replacePdfPage(jobId, pageNo, imageFile) {
  if (DEMO_MODE) {
    const job = demoState.jobs[jobId];
    if (!job) throw new Error("Demo scan job was not found");
    job.pages = job.pages.map((page) => Number(page.page_no) === Number(pageNo) ? {
      ...page, thumb_url: demoPageImageDataUrl(job.candidate_code, pageNo, false), verdict: "verified",
      blur_score: 246.4, needs_fix: false, fixed: true, reason: null,
      sha256: `sha256:${demoHash(`${jobId}-page-${pageNo}-r2`)}`,
    } : page);
    const manifestPage = job.manifest.pages.find((page) => Number(page.page_no) === Number(pageNo));
    if (manifestPage) {
      const newHash = `sha256:${demoHash(`${jobId}-page-${pageNo}-r2`)}`;
      manifestPage.sha256 = newHash;
      manifestPage.quality = "verified";
      manifestPage.revision_count = Number(manifestPage.revision_count || 1) + 1;
      manifestPage.revisions = [...(manifestPage.revisions || []), { revision_no: manifestPage.revision_count, reason: `Operator correction scan · ${imageFile?.name || "replacement image"}`, sha256: newHash }];
    }
    job.manifest.issues = job.manifest.issues.map((issue) => Number(issue.page_no) === Number(pageNo) ? { ...issue, status: "resolved", blocking: false, message: "Replacement scan passed sharpness and identity checks." } : issue);
    job.manifest.blocking_issue_count = 0;
    job.manifest.status = "verified";
    job.manifest.verified_at = new Date().toISOString();
    job.script_manifest = job.manifest;
    demoState.jobs[jobId] = job;
    saveDemoState();
    return JSON.parse(JSON.stringify(job));
  }
  const fd = new FormData();
  fd.append("file", imageFile);
  return (await client.post(`/pdf/${jobId}/page/${pageNo}/replace`, fd, { headers: { "Content-Type": "multipart/form-data" } })).data;
}
export async function finalizePdfJob(jobId) {
  if (DEMO_MODE) {
    const job = demoState.jobs[jobId];
    if (!job) throw new Error("Demo scan job was not found");
    if (job.pages.some((page) => page.needs_fix && !page.fixed) || Number(job.manifest?.blocking_issue_count || 0) > 0) {
      const error = new Error("Resolve every ScriptDNA blocker before finalization");
      error.response = { data: { detail: error.message } };
      throw error;
    }
    const bundleId = job.candidate_code || `BUNDLE-${jobId}`;
    const bundle = {
      ...demoBundle(bundleId, job.candidate_code, job.total_pages),
      subject: job.subject, ingested_at: new Date().toISOString(), manifest: job.manifest,
      page_count: job.total_pages,
    };
    demoState.bundles[bundleId] = bundle;
    if (!demoState.queue.some((item) => item.bundle_id === bundleId)) {
      demoState.queue.unshift({ bundle_id: bundleId, candidate_code: job.candidate_code, subject: job.subject, page_count: job.total_pages, ingested_at: bundle.ingested_at, status: "ready", manifest_status: "verified", _demo: true });
    }
    job.status = "finalized";
    job.bundle_id = bundleId;
    job.final_pdf_url = finalPdfUrl(jobId);
    demoState.jobs[jobId] = job;
    saveDemoState();
    return { job_id: jobId, bundle_id: bundleId, final_pdf_url: job.final_pdf_url, status: "finalized", _demo: true };
  }
  return (await client.post(`/pdf/${jobId}/finalize`)).data;
}
export function jobPageImageUrl(jobId, pageNo) {
  if (DEMO_MODE) {
    const job = demoState.jobs[jobId];
    return job?.pages?.find((page) => Number(page.page_no) === Number(pageNo))?.thumb_url || demoPageImageDataUrl(job?.candidate_code || jobId, pageNo, false);
  }
  return `${BASE}/pdf/${jobId}/page/${pageNo}/image`;
}
export function finalPdfUrl(jobId) {
  if (DEMO_MODE) {
    const receipt = `DRISHTI OSM FINAL SCRIPT\nJob: ${jobId}\nManifest: cryptographically sealed demo receipt\nGenerated: ${new Date().toISOString()}\n`;
    return `data:application/pdf;charset=utf-8,${encodeURIComponent(receipt)}`;
  }
  return `${BASE}/pdf/${jobId}/final.pdf`;
}

// ---- generations ----
export async function generateAnswer(prompt, subject) {
  return (await client.post("/generate", { prompt, subject })).data;
}
export async function fetchGenerations() { return (await client.get("/generations")).data.items; }
export async function fetchGeneration(id) { return (await client.get(`/generations/${id}`)).data; }

// ---- OSM integrity workspaces ----
// These deterministic payloads keep the complete judge flow available when a
// laptop is offline or a newer backend module has not been deployed yet. They
// are intentionally tagged so the UI can be transparent about demo-safe data.
const DEMO_MODERATION_CASES = [
  {
    case_id: "MOD-2607-118", bundle_id: "DL12-BST-09482", candidate_code: "DL12-BST-09482",
    subject: "Business Studies", question: "Q18", risk_score: 92, priority: "high",
    route: "blind_second_mark", queue_age_minutes: 8, human_mark: 2, ai_mark: 5,
    max_mark: 6, rubric_version: "BST-2026-v3", status: "open",
    signals: [
      { key: "mark_gap", label: "Human / twin variance", score: 96, contribution: 28, detail: "3-mark difference after the human decision was locked." },
      { key: "scan_uncertainty", label: "Handwriting uncertainty", score: 81, contribution: 21, detail: "Two overwritten lines reduce text confidence on page 13." },
      { key: "marker_drift", label: "Evaluator drift", score: 74, contribution: 18, detail: "Evaluator is +1.8 standard deviations from the seed baseline." },
      { key: "continuation", label: "Unexpected continuation", score: 68, contribution: 14, detail: "Answer continues from page 12 to an untagged region on page 13." },
    ],
    evidence: [
      { page: 12, region: "R12-C", rubric: "Q18.2", label: "Delegation transfers authority with accountability." },
      { page: 13, region: "R13-A", rubric: "Q18.3", label: "Candidate gives a relevant application example." },
    ],
  },
  {
    case_id: "MOD-2607-121", bundle_id: "RJ04-BST-12773", candidate_code: "RJ04-BST-12773",
    subject: "Business Studies", question: "Q12", risk_score: 84, priority: "high",
    route: "blind_second_mark", queue_age_minutes: 12, human_mark: 0, ai_mark: 3,
    max_mark: 4, rubric_version: "BST-2026-v3", status: "open",
    signals: [
      { key: "zero_extreme", label: "Zero-mark extreme", score: 90, contribution: 25, detail: "A complete answer region was classified as blank by the evaluator." },
      { key: "answer_map", label: "AnswerMap mismatch", score: 87, contribution: 24, detail: "Q12 appears under a Q13 heading on page 9." },
      { key: "mark_gap", label: "Human / twin variance", score: 82, contribution: 19, detail: "Independent twin found three rubric-aligned points." },
    ],
    evidence: [{ page: 9, region: "R09-B", rubric: "Q12.1-Q12.3", label: "Three points mapped beneath the adjacent question heading." }],
  },
  {
    case_id: "MOD-2607-129", bundle_id: "UP18-BST-22091", candidate_code: "UP18-BST-22091",
    subject: "Business Studies", question: "Q23", risk_score: 67, priority: "medium",
    route: "focused_check", queue_age_minutes: 19, human_mark: 5, ai_mark: 4,
    max_mark: 6, rubric_version: "BST-2026-v3", status: "open",
    signals: [
      { key: "rubric_ambiguity", label: "Rubric ambiguity", score: 73, contribution: 23, detail: "Response uses an accepted equivalent phrase not present in v2." },
      { key: "marking_speed", label: "Unusual marking speed", score: 61, contribution: 16, detail: "Decision was completed in 14 seconds versus a 48-second baseline." },
    ],
    evidence: [{ page: 18, region: "R18-D", rubric: "Q23.4", label: "Equivalent phrasing may satisfy the clarified criterion." }],
  },
  {
    case_id: "MOD-2607-135", bundle_id: "KL07-BST-00842", candidate_code: "KL07-BST-00842",
    subject: "Business Studies", question: "Q06", risk_score: 34, priority: "low",
    route: "auto_finalize", queue_age_minutes: 24, human_mark: 3, ai_mark: 3,
    max_mark: 3, rubric_version: "BST-2026-v3", status: "open",
    signals: [{ key: "scan_uncertainty", label: "Minor scan uncertainty", score: 32, contribution: 8, detail: "Low contrast at the page edge; all rubric evidence remains readable." }],
    evidence: [{ page: 5, region: "R05-A", rubric: "Q06.1-Q06.3", label: "All three expected concepts are legible and aligned." }],
  },
];

const DEMO_MARKER_SESSION = {
  session_id: "MGS-ARUN-0721", evaluator: "Arun Sharma", subject: "Business Studies",
  status: "active", calibrated: true, calibration_score: 96, seed_accuracy: 94,
  marked_count: 38, pace_seconds: 52, baseline_pace_seconds: 49, duration_minutes: 86,
  consecutive_seed_failures: 0, last_passed_seed_at: 32, drift_sigma: 0.4,
  next_checkpoint_in: 4, wellbeing_note: "Pace and agreement are within the evaluator baseline.",
  checkpoints: [
    { id: "SEED-04", at: "13:18", result: "pass", residual: 0, label: "Gold response matched" },
    { id: "SEED-07", at: "13:42", result: "pass", residual: 1, label: "Within tolerance" },
    { id: "SEED-11", at: "14:07", result: "pass", residual: 0, label: "Gold response matched" },
  ],
  _demo: true,
};

const DEMO_RUBRICS = [
  {
    rubric_id: "BST-2026", subject: "Business Studies", active_version: "BST-2026-v3",
    versions: [
      { version_id: "BST-2026-v3", number: 3, status: "active", created_at: "2026-07-20T10:30:00Z", author: "Dr S. Iyer", approver: "M. Nair", summary: "Accepted ‘delegation of authority’ as equivalent phrasing in Q23.4.", affected_question: "Q23" },
      { version_id: "BST-2026-v2", number: 2, status: "superseded", created_at: "2026-07-18T08:15:00Z", author: "Dr S. Iyer", approver: "R. Menon", summary: "Clarified application marks for Q18 case study.", affected_question: "Q18" },
      { version_id: "BST-2026-v1", number: 1, status: "superseded", created_at: "2026-07-15T06:00:00Z", author: "CBSE Scheme Cell", approver: "Chief Examiner", summary: "Original approved marking scheme.", affected_question: "All" },
    ],
    _demo: true,
  },
];

const DEMO_IMPACT = {
  impact_id: "IMP-BST-V4-01", question: "Q23", scanned_responses: 184320,
  potentially_affected: 47, reopened: 0, status: "preview_only",
  reason: "Equivalent phrase appears in OCR evidence but was absent from the active criterion.",
  cases: [
    { rereview_id: "RR-2607-041", candidate_code: "DL12-BST-44102", question: "Q23", page: 18, max_mark: 6, evidence: "‘Delegation of authority with retained accountability’", status: "pending" },
    { rereview_id: "RR-2607-042", candidate_code: "MH02-BST-73018", question: "Q23", page: 17, max_mark: 6, evidence: "‘Authority is passed down while responsibility remains’", status: "pending" },
    { rereview_id: "RR-2607-043", candidate_code: "KA09-BST-21870", question: "Q23", page: 19, max_mark: 6, evidence: "‘Transfer of decision power to a subordinate’", status: "pending" },
  ],
  _demo: true,
};

const DEMO_PASSPORT = {
  candidate_code: "DL12-BST-09482", candidate_name: "Aarav S.", subject: "Business Studies",
  exam: "CBSE Class XII 2026", set_code: "BST/3/1", total_mark: 63, max_mark: 80,
  result_status: "finalized", rubric_version: "BST-2026-v3", generated_at: "2026-07-21T09:20:00+05:30",
  manifest: {
    expected_pages: 24, verified_pages: 24, supplements: 1, maps_graphs: 0, integrity_status: "verified",
    fingerprint: "8C7A-21F0-B39D-6E44",
    pages: Array.from({ length: 24 }, (_, i) => ({ page: i + 1, type: i === 23 ? "supplement" : "main", status: "verified", revision: i === 10 ? 2 : 1 })),
  },
  questions: [
    { question: "Q06", pages: [5], regions: ["R05-A"], mark: 3, max_mark: 3, rubric: "Q06.1-Q06.3", status: "final" },
    { question: "Q12", pages: [9], regions: ["R09-B"], mark: 3, max_mark: 4, rubric: "Q12.1-Q12.4", status: "final" },
    { question: "Q18", pages: [12, 13], regions: ["R12-C", "R13-A"], mark: 5, max_mark: 6, rubric: "Q18.1-Q18.4", status: "moderated" },
    { question: "Q23", pages: [18, 24], regions: ["R18-D", "R24-A"], mark: 6, max_mark: 6, rubric: "Q23.1-Q23.4", status: "final" },
  ],
  appeals: [
    { appeal_id: "APL-2607-0018", question: "Q18", page: 13, category: "Blurred page", status: "resolved", submitted_at: "2026-07-20T12:40:00+05:30", sla: "Resolved in 4h 12m", outcome: "Scan verified; awarded mark unchanged." },
  ],
  _demo: true,
};

function cloneDemo(value) {
  return JSON.parse(JSON.stringify(value));
}

function canFallback(error) {
  const status = error?.response?.status;
  return DEMO_MODE || !error?.response || status === 404 || status === 501 || status >= 500;
}

function unwrapItems(data, keys = []) {
  if (Array.isArray(data)) return data;
  for (const key of ["items", ...keys]) if (Array.isArray(data?.[key])) return data[key];
  return [];
}

export async function fetchModerationQueue() {
  if (DEMO_MODE) return cloneDemo(DEMO_MODERATION_CASES).map((item) => ({ ...item, _demo: true }));
  try {
    const { data } = await client.get("/moderation/queue");
    return unwrapItems(data, ["cases", "queue"]);
  } catch (error) {
    if (canFallback(error)) return cloneDemo(DEMO_MODERATION_CASES).map((item) => ({ ...item, _demo: true }));
    throw error;
  }
}

export async function decideModeration(id, decision) {
  if (!DEMO_MODE) {
    const action = decision.action || decision.route || decision.decision;
    const apiDecision = action === "focused_check" ? "focused_check_complete"
      : action === "finalize_current" ? "uphold"
        : action === "blind_second_mark" && decision.fresh_mark == null ? "re_evaluate" : action;
    const payload = {
      decision: apiDecision,
      moderator_id: decision.moderator_id || "MOD-001",
      fresh_mark: decision.fresh_mark,
      reason: decision.reason || "Human moderator reviewed the evidence trace.",
    };
    try { return (await client.post(`/moderation/${id}/decision`, payload)).data; }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  return { case_id: id, status: "resolved", ...decision, decided_at: new Date().toISOString(), _demo: true };
}

export async function startMarkerSession(payload = {}) {
  if (!DEMO_MODE) {
    const request = {
      evaluator_id: payload.evaluator_id || payload.evaluator || "EVAL-DEMO",
      calibration_marks: payload.calibration_marks || { "CAL-01": 1, "CAL-02": 4, "CAL-03": 6 },
    };
    try {
      const data = (await client.post("/marker-sessions", request)).data;
      return {
        ...data,
        status: data.status === "monitoring" ? "active" : data.status,
        calibrated: data.calibration?.status === "passed",
        calibration_score: Math.round(Number(data.calibration?.score || 0) * 100),
        seed_accuracy: Math.round((1 - Number(data.seed_failure_rate || 0)) * 100),
        consecutive_seed_failures: data.consecutive_failures || 0,
        drift_sigma: Number(data.ewma_residual || 0),
        wellbeing_note: data.wellbeing_notice,
      };
    }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  return { ...cloneDemo(DEMO_MARKER_SESSION), ...payload };
}

export async function submitMarkerSeed(id, payload = {}) {
  if (!DEMO_MODE) {
    const failed = payload.result === "fail" || payload.simulate_failure;
    const checkpoint = {
      script_id: payload.seed_id || "GOLD-DEMO",
      q_no: payload.q_no || "Q23",
      awarded_mark: failed ? 0 : 5,
      gold_mark: 5,
      max_mark: 5,
      marking_seconds: failed ? 12 : 52,
    };
    try {
      let data = (await client.post(`/marker-sessions/${id}/seed`, checkpoint)).data;
      if (failed && data.status !== "paused") data = (await client.post(`/marker-sessions/${id}/seed`, { ...checkpoint, script_id: `${checkpoint.script_id}-2` })).data;
      return {
        ...data,
        session_id: id,
        status: data.status === "monitoring" ? "active" : data.status,
        seed_accuracy: Math.round((1 - Number(data.seed_failure_rate || 0)) * 100),
        consecutive_seed_failures: data.consecutive_failures || 0,
        drift_sigma: Number(data.ewma_residual || 0),
        wellbeing_note: data.wellbeing_notice,
        checkpoints: (data.checkpoints || []).map((row) => ({
          ...row, id: row.checkpoint_id, result: row.passed ? "pass" : "fail",
          label: row.passed ? "Within tolerance" : "Outside tolerance", at: row.marked_at,
        })),
      };
    }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  const failed = payload.result === "fail" || payload.simulate_failure;
  return {
    ...cloneDemo(DEMO_MARKER_SESSION), session_id: id, status: failed ? "paused" : "active",
    seed_accuracy: failed ? 86 : 95, consecutive_seed_failures: failed ? 2 : 0,
    drift_sigma: failed ? 1.8 : 0.3, marked_count: 42, last_passed_seed_at: 32,
    wellbeing_note: failed
      ? "Agreement and pace moved outside the evaluator baseline. New allocation is paused pending calibration."
      : "Checkpoint passed. Allocation remains active.",
    checkpoints: [
      ...cloneDemo(DEMO_MARKER_SESSION.checkpoints),
      { id: payload.seed_id || "SEED-14", at: "14:34", result: failed ? "fail" : "pass", residual: failed ? 3 : 0, label: failed ? "Outside tolerance" : "Gold response matched" },
    ],
    _demo: true,
  };
}

export async function fetchBackread(id) {
  if (!DEMO_MODE) {
    try {
      const { data } = await client.get(`/marker-sessions/${id}/backread`);
      return unwrapItems(data, ["cases", "queue"]).map((item, index) => ({
        ...item, backread_id: item.backread_id || `${id}-BR-${index + 1}`,
        question: item.question || item.q_no || "Mapped questions",
        reason: item.reason || "Decision falls after the last passed seed",
        sequence: item.sequence || index + 1,
      }));
    } catch (error) { if (!canFallback(error)) throw error; }
  }
  return [
    { backread_id: "BR-331", bundle_id: "DL12-BST-77104", question: "Q18", sequence: 33, reason: "First decision after last passed seed", status: "blind_review" },
    { backread_id: "BR-332", bundle_id: "RJ04-BST-20118", question: "Q12", sequence: 36, reason: "Fast decision plus zero mark", status: "blind_review" },
    { backread_id: "BR-333", bundle_id: "UP18-BST-90814", question: "Q23", sequence: 39, reason: "Rubric ambiguity signal", status: "blind_review" },
    { backread_id: "BR-334", bundle_id: "MH02-BST-54007", question: "Q18", sequence: 42, reason: "Latest decision before pause", status: "blind_review" },
  ].map((item) => ({ ...item, _demo: true }));
}

export async function fetchRubrics() {
  if (!DEMO_MODE) {
    try {
      const { data } = await client.get("/rubrics/bst-2026/versions");
      const versions = unwrapItems(data, ["versions"]).map((version) => ({
        ...version,
        number: version.number ?? version.version_no,
        summary: version.summary || version.change_summary,
        affected_question: version.affected_question || version.affected_question_ids?.[0] || "All",
      }));
      const active = versions.find((version) => version.status === "active");
      return [{ rubric_id: data.rubric_id || "bst-2026", subject: versions[0]?.subject || "Business Studies", active_version: active?.version_id, versions }];
    } catch (error) { if (!canFallback(error)) throw error; }
  }
  return cloneDemo(DEMO_RUBRICS);
}

export async function createRubricVersion(id, payload) {
  if (!DEMO_MODE) {
    const rubricId = String(id || "bst-2026").toLowerCase();
    const request = {
      author: payload.author || "Scheme Cell",
      change_summary: payload.change_summary || payload.summary,
      affected_question_ids: payload.affected_question_ids || [payload.affected_question || "Q23"],
      changes: payload.changes || {
        [payload.affected_question || "Q23"]: { clarification: payload.clarification || payload.summary },
      },
    };
    try {
      const version = (await client.post(`/rubrics/${rubricId}/versions`, request)).data;
      return { ...version, number: version.version_no, summary: version.change_summary, affected_question: version.affected_question_ids?.[0] };
    }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  return {
    version_id: `${id}-v4`, number: 4, status: "draft", created_at: new Date().toISOString(),
    author: "Scheme Cell", approver: null, ...payload, _demo: true,
  };
}

export async function impactRubric(id, payload = {}) {
  if (!DEMO_MODE) {
    const rubricId = String(id || "bst-2026").toLowerCase();
    try {
      const data = (await client.post(`/rubrics/${rubricId}/impact`, {
        version_id: payload.version_id,
        actor: payload.actor || "SCHEME-CONTROLLER",
      })).data;
      return {
        ...data,
        potentially_affected: data.potentially_affected ?? data.affected_count,
        scanned_responses: data.scanned_responses ?? 184320,
        cases: (data.cases || data.items || []).map((item) => ({
          ...item,
          question: item.question || item.q_no,
          page: item.page || item.page_no || 1,
          max_mark: item.max_mark || DEMO_SCHEME.find((row) => row.q_no === (item.q_no || item.question))?.marks || 6,
          evidence: item.evidence || "Secured answer evidence is available to the assigned blind reviewer.",
        })),
      };
    }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  return { ...cloneDemo(DEMO_IMPACT), ...payload, rubric_id: id };
}

export async function decideRereview(id, decision) {
  if (!DEMO_MODE) {
    const request = {
      reviewer_id: decision.reviewer_id || "REVIEWER-2",
      fresh_mark: decision.fresh_mark ?? decision.mark,
      rationale: decision.rationale || decision.reason || "Fresh blind review against the clarified rubric.",
    };
    try { return (await client.post(`/rereviews/${id}/decision`, request)).data; }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  return { rereview_id: id, status: "decided", ...decision, decided_at: new Date().toISOString(), _demo: true };
}

export async function fetchCandidatePassport(candidateCode) {
  if (!DEMO_MODE) {
    try {
      const data = (await client.get(`/candidate/passport/${encodeURIComponent(candidateCode)}`)).data;
      return {
        ...data,
        max_mark: data.max_mark || 80,
        rubric_version: data.rubric_version || data.rubric_version_id,
        manifest: {
          ...(data.manifest || {}),
          expected_pages: data.manifest?.expected_pages ?? data.manifest?.page_count ?? data.manifest?.pages?.length,
          verified_pages: data.manifest?.verified_pages ?? data.manifest?.pages?.length,
          integrity_status: data.manifest?.integrity_status || data.manifest?.status,
          fingerprint: data.manifest?.fingerprint || data.manifest?.manifest_id,
          pages: (data.manifest?.pages || []).map((page) => ({
            ...page, page: page.page ?? page.page_no, type: page.type || page.page_type,
            status: page.status || "verified", revision: page.revision || page.revision_count || 1,
          })),
        },
        questions: (data.questions || []).map((question) => ({
          ...question,
          question: question.question || question.q_no,
          pages: question.pages || question.page_nos || [],
          mark: question.mark ?? question.awarded_mark,
          max_mark: question.max_mark || DEMO_SCHEME.find((row) => row.q_no === (question.q_no || question.question))?.marks || 0,
          rubric: question.rubric || question.rubric_version_id,
        })),
        appeals: (data.appeals || []).map((appeal) => ({
          ...appeal,
          question: appeal.question || appeal.q_no,
          page: appeal.page || appeal.page_nos?.[0],
          submitted_at: appeal.submitted_at || appeal.created_at,
          sla: appeal.sla || (appeal.sla_due_at ? `Decision due ${new Date(appeal.sla_due_at).toLocaleDateString()}` : undefined),
        })),
      };
    }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  return { ...cloneDemo(DEMO_PASSPORT), candidate_code: candidateCode || DEMO_PASSPORT.candidate_code };
}

export async function submitCandidateAppeal(payload) {
  if (!DEMO_MODE) {
    const categoryMap = {
      "Missing page": "missing_page",
      "Missing supplementary sheet": "missing_supplement",
      "Missing map or graph": "missing_map_or_graph",
      "Blurred page": "blurred_page",
      "Incorrect answer book": "incorrect_answer_book",
      "Evaluated against a different set": "wrong_question_set",
      "Answer appears unevaluated": "marking_review",
    };
    const request = {
      candidate_code: payload.candidate_code,
      q_no: payload.q_no || payload.question,
      page_nos: payload.page_nos || [Number(payload.page)],
      category: categoryMap[payload.category] || payload.category,
      statement: payload.statement || payload.description || "Evidence review requested.",
    };
    try {
      const data = (await client.post("/candidate/appeals", request)).data;
      return {
        ...data,
        question: data.question || data.q_no,
        page: data.page || data.page_nos?.[0],
        category: payload.category,
        submitted_at: data.submitted_at || data.created_at,
        sla: data.sla || (data.sla_due_at ? `Decision due ${new Date(data.sla_due_at).toLocaleDateString()}` : undefined),
        evidence_receipt: data.evidence_receipt || data.evidence_packet?.manifest_id,
      };
    }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  return {
    appeal_id: `APL-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`,
    status: "submitted", submitted_at: new Date().toISOString(), sla: "Decision due within 7 days",
    evidence_receipt: `EV-${String(Date.now()).slice(-8)}`, ...payload, _demo: true,
  };
}

export async function fetchAnswerMap(id) {
  if (!DEMO_MODE) {
    try { return (await client.get(`/bundle/${id}/answer-map`)).data; }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  return { bundle_id: id, ...cloneDemo(demoState.bundles[id]?.answer_map || demoAnswerMap()), _demo: true };
}

export async function verifyManifest(jobId) {
  if (!DEMO_MODE) {
    try { return (await client.post(`/pdf/${jobId}/verify-manifest`)).data; }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  const job = demoState.jobs[jobId];
  if (!job) return { job_id: jobId, status: "verified", expected_pages: 0, verified_pages: 0, blockers: [], _demo: true };
  const unresolved = job.pages.filter((page) => page.needs_fix && !page.fixed);
  job.manifest = {
    ...(job.manifest || {}),
    status: unresolved.length ? "blocked" : "verified",
    expected_page_count: job.total_pages,
    observed_page_count: job.total_pages,
    blocking_issue_count: unresolved.length,
    verified_at: new Date().toISOString(),
    _demo: true,
  };
  job.script_manifest = job.manifest;
  demoState.jobs[jobId] = job;
  saveDemoState();
  return { job_id: jobId, manifest: cloneDemo(job.manifest), _demo: true };
}

export async function resetDemo() {
  if (!DEMO_MODE) {
    try { return (await client.post("/demo/reset")).data; }
    catch (error) { if (!canFallback(error)) throw error; }
  }
  demoState = initialDemoState();
  saveDemoState();
  return { reset: true, at: new Date().toISOString(), _demo: true };
}

export async function fetchAuditEvents(params = {}) {
  if (!DEMO_MODE) {
    try {
      const { data } = await client.get("/audit-events", { params });
      return {
        ...data,
        items: unwrapItems(data, ["events", "audit_events"]),
        chain_valid: data.chain_valid ?? data.verification?.valid ?? true,
      };
    } catch (error) { if (!canFallback(error)) throw error; }
  }
  const items = [
    { event_id: "EVT-260721-0042", action: "rereview.decision_sealed", actor: "Meera Nair", role: "moderator", entity_id: "RR-2607-041", at: "2026-07-21T14:36:12+05:30", previous_hash: "91af…20c7", event_hash: "04bd…9e31" },
    { event_id: "EVT-260721-0041", action: "marker.allocation_paused", actor: "MarkerGuard policy", role: "system", entity_id: "MGS-ARUN-0721", at: "2026-07-21T14:34:08+05:30", previous_hash: "c821…d21e", event_hash: "91af…20c7" },
    { event_id: "EVT-260721-0040", action: "rubric.impact_previewed", actor: "Dr S. Iyer", role: "scheme_author", entity_id: "IMP-BST-V4-01", at: "2026-07-21T14:31:44+05:30", previous_hash: "1c70…7a44", event_hash: "c821…d21e" },
    { event_id: "EVT-260721-0039", action: "appeal.evidence_sealed", actor: "Candidate DL12-BST-09482", role: "candidate", entity_id: "APL-2607-0018", at: "2026-07-21T14:29:03+05:30", previous_hash: "genesis", event_hash: "1c70…7a44" },
  ].map((event) => ({
    ...event,
    occurred_at: event.at,
    aggregate_id: event.entity_id,
    actor_role: event.role,
    hash: event.event_hash,
    _demo: true,
  }));
  return { items, total: items.length, chain_valid: true, verification: { valid: true, checked_events: items.length }, _demo: true };
}

export default client;
