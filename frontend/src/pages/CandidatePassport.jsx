import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle, ArrowRight, BadgeCheck, BookOpenCheck, CheckCircle2, Clock3,
  FileCheck2, FileSearch, Fingerprint, Loader2, LockKeyhole, MapPinned,
  RefreshCw, ScanLine, Search, Send, ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import StatusPill from "../components/StatusPill";
import { fetchCandidatePassport, submitCandidateAppeal } from "../lib/api";

const ISSUE_CATEGORIES = [
  "Missing page",
  "Missing supplementary sheet",
  "Missing map or graph",
  "Blurred page",
  "Incorrect answer book",
  "Evaluated against a different set",
  "Answer appears unevaluated",
];

function normalisePassport(data) {
  const manifest = data.manifest || data.script_manifest || {};
  const expected = Number(manifest.expected_pages ?? data.page_count ?? 0);
  const pages = manifest.pages || Array.from({ length: expected }, (_, index) => ({ page: index + 1, type: "main", status: "verified", revision: 1 }));
  return {
    ...data,
    candidate_code: data.candidate_code || data.code,
    manifest: { ...manifest, expected_pages: expected || pages.length, verified_pages: Number(manifest.verified_pages ?? pages.filter((page) => page.status === "verified").length), pages },
    questions: data.questions || data.answer_map || [],
    appeals: data.appeals || [],
  };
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

export default function CandidatePassport() {
  const [candidateCode, setCandidateCode] = useState("DL12-BST-09482");
  const [passport, setPassport] = useState(null);
  const [activeQuestion, setActiveQuestion] = useState("");
  const [activePage, setActivePage] = useState("");
  const [category, setCategory] = useState(ISSUE_CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [watermark, setWatermark] = useState("");

  const loadPassport = useCallback(async (code = candidateCode) => {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      setError("Enter the candidate code printed on the result record.");
      return;
    }
    setLoading(true);
    setError("");
    setReceipt(null);
    try {
      const data = normalisePassport(await fetchCandidatePassport(cleanCode));
      setPassport(data);
      setCandidateCode(data.candidate_code || cleanCode);
      const firstQuestion = data.questions?.[0]?.question || data.questions?.[0]?.q_no || "";
      setActiveQuestion(firstQuestion);
      setActivePage(String(data.questions?.[0]?.pages?.[0] || data.manifest.pages?.[0]?.page || ""));
      setWatermark(`${data.candidate_code || cleanCode} · VIEW ${new Date().toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}`);
    } catch (requestError) {
      setPassport(null);
      setError("The proof passport could not be loaded. Verify the candidate code and try again.");
    } finally {
      setLoading(false);
    }
  }, [candidateCode]);

  useEffect(() => { loadPassport("DL12-BST-09482"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedQuestion = useMemo(() => passport?.questions.find((item) => (item.question || item.q_no) === activeQuestion), [passport, activeQuestion]);
  const appealPages = selectedQuestion?.pages?.length ? selectedQuestion.pages : passport?.manifest.pages.map((page) => page.page) || [];
  const resultPercent = passport ? Math.round((Number(passport.total_mark || 0) / Math.max(1, Number(passport.max_mark || 1))) * 100) : 0;

  const selectQuestion = (question) => {
    const qNo = question.question || question.q_no;
    setActiveQuestion(qNo);
    setActivePage(String(question.pages?.[0] || ""));
    setReceipt(null);
  };

  const submitAppeal = async (event) => {
    event.preventDefault();
    if (!activeQuestion || !activePage) {
      toast.error("Select the question and exact answer-book page.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitCandidateAppeal({
        candidate_code: passport.candidate_code,
        question: activeQuestion,
        page: Number(activePage),
        category,
        description: description.trim(),
        manifest_fingerprint: passport.manifest.fingerprint,
        rubric_version: passport.rubric_version,
      });
      setReceipt(result);
      setPassport((current) => ({ ...current, appeals: [result, ...(current.appeals || [])] }));
      setDescription("");
      toast.success(`Appeal ${result.appeal_id} submitted with its evidence packet`);
    } catch (requestError) {
      toast.error("Appeal was not submitted. Your selections remain available to retry.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="candidate-passport">
      <PageHeader
        stage="Candidate Proof Passport"
        title="Your Script. Your Evidence."
        description="A privacy-safe record of every scanned page, mapped answer, awarded mark and correction—plus a precise route to re-evaluation."
        right={passport && <StatusPill status="verified" label="Candidate-authenticated view" />}
      />
      <ScanBeam />

      <form onSubmit={(event) => { event.preventDefault(); loadPassport(); }} className="glass flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-end" role="search">
        <div className="min-w-0 flex-1">
          <label htmlFor="candidate-code" className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">Candidate code</label>
          <div className="relative mt-2"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input id="candidate-code" value={candidateCode} onChange={(event) => setCandidateCode(event.target.value)} autoComplete="off" spellCheck="false"
            className="min-h-12 w-full border border-white/[0.1] bg-black/30 pl-10 pr-3 font-mono text-base uppercase outline-none focus:border-[var(--accent)]" /></div>
          <p className="mt-1 text-xs text-muted-foreground">Use the pseudonymous code from the result record. Aadhaar is not required.</p>
        </div>
        <button type="submit" disabled={loading} className="inline-flex min-h-12 items-center justify-center gap-2 bg-[var(--accent)] px-5 text-sm font-semibold text-background transition-colors hover:bg-foreground disabled:cursor-not-allowed disabled:opacity-50">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileSearch className="h-4 w-4" aria-hidden="true" />} Open proof passport
        </button>
      </form>

      {error && (
        <div className="flex flex-col gap-3 border border-rejected/30 bg-rejected/10 p-4 sm:flex-row sm:items-center sm:justify-between" role="alert"><span className="text-sm text-rejected">{error}</span><button onClick={() => loadPassport()} className="min-h-11 border border-rejected/40 px-4 text-sm font-semibold text-rejected">Retry</button></div>
      )}

      {loading && !passport ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Loading candidate proof passport">{[0, 1, 2, 3].map((item) => <div key={item} className="glass h-32 animate-pulse rounded-2xl" />)}</div>
      ) : passport && (
        <div className="relative space-y-6 overflow-hidden">
          <div className="pointer-events-none absolute inset-0 z-10 grid select-none grid-cols-1 content-around overflow-hidden opacity-[0.035] sm:grid-cols-2" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => <span key={index} className="-rotate-12 whitespace-nowrap font-mono text-sm uppercase tracking-[0.22em] text-foreground">{watermark}</span>)}
          </div>

          <section className="relative z-20 flex flex-col gap-5 border-l-4 border-verified bg-verified/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <BadgeCheck className="mt-0.5 h-6 w-6 shrink-0 text-verified" aria-hidden="true" />
              <div><div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-2xl">{passport.candidate_name || "Candidate"}</h2><StatusPill status="verified" label={passport.result_status || "finalized"} /></div><p className="mt-1 text-sm text-muted-foreground">{passport.candidate_code} · {passport.exam} · {passport.subject}</p></div>
            </div>
            <div className="border border-white/[0.09] bg-black/20 px-5 py-3 text-left sm:text-right"><div className="font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground">Awarded total</div><div className="metric-number mt-1 font-display text-4xl">{passport.total_mark}<span className="text-lg text-muted-foreground">/{passport.max_mark}</span></div></div>
          </section>

          <section className="relative z-20 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Candidate evidence summary">
            <Metric icon={BookOpenCheck} label="Result" value={`${resultPercent}%`} detail={`${passport.total_mark} of ${passport.max_mark} awarded`} tone="text-[color:var(--accent)]" />
            <Metric icon={FileCheck2} label="Pages verified" value={`${passport.manifest.verified_pages}/${passport.manifest.expected_pages}`} detail={`${passport.manifest.supplements || 0} supplementary sheet`} tone="text-verified" />
            <Metric icon={MapPinned} label="Answers mapped" value={passport.questions.length} detail="Question-to-page evidence links" />
            <Metric icon={BookOpenCheck} label="Rubric version" value={passport.rubric_version || "—"} detail={`Paper set ${passport.set_code || "verified"}`} />
          </section>

          {passport._demo && (
            <div className="relative z-20 flex items-start gap-3 border-l-2 border-[var(--accent)] bg-white/[0.025] px-4 py-3" role="status"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--accent)]" aria-hidden="true" /><p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">Demonstration record.</span> Candidate data and fingerprints on this screen are synthetic.</p></div>
          )}

          <section className="relative z-20 grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
            <article className="glass rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div><div className="flex items-center gap-2"><Fingerprint className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-2xl">ScriptDNA manifest</h2></div><p className="mt-1 text-xs text-muted-foreground">Every box is a verified page identity, not just a page count.</p></div>
                <StatusPill status={passport.manifest.integrity_status || "verified"} label="Manifest sealed" />
              </div>
              <div className="mt-5 grid grid-cols-6 gap-2 sm:grid-cols-8" aria-label="Answer book pages">
                {passport.manifest.pages.map((page) => {
                  const selected = String(page.page) === activePage;
                  const supplement = page.type === "supplement";
                  return (
                    <button key={page.page} type="button" onClick={() => setActivePage(String(page.page))} aria-pressed={selected} aria-label={`Page ${page.page}, ${page.status}, ${supplement ? "supplementary sheet" : "main answer book"}`}
                      className={`relative grid aspect-square min-h-11 place-items-center border font-mono text-[10px] transition-colors ${selected ? "border-[var(--accent)] bg-[var(--accent)] text-background" : supplement ? "border-flagged/40 bg-flagged/10 text-flagged hover:bg-flagged/20" : "border-verified/25 bg-verified/[0.07] text-verified hover:bg-verified/[0.14]"}`}>
                      {page.page}
                      {Number(page.revision || 1) > 1 && <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-flagged text-[8px] text-background" aria-label={`Revision ${page.revision}`}>{page.revision}</span>}
                    </button>
                  );
                })}
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="border border-white/[0.08] bg-black/20 p-3"><div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Manifest fingerprint</div><div className="mt-1 break-all font-mono text-xs text-[color:var(--accent)]">{passport.manifest.fingerprint || "Fingerprint sealed"}</div></div>
                <div className="border border-white/[0.08] bg-black/20 p-3"><div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Selected page</div><div className="mt-1 font-mono text-xs">Page {activePage || "—"} · Revision {passport.manifest.pages.find((page) => String(page.page) === activePage)?.revision || 1}</div></div>
              </div>
            </article>

            <article className="glass-strong rounded-2xl p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4"><div><div className="flex items-center gap-2"><ScanLine className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-2xl">AnswerMap</h2></div><p className="mt-1 text-xs text-muted-foreground">Select a question to see its exact pages, regions and scheme criterion.</p></div><StatusPill status="verified" label="AI scores hidden" /></div>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {passport.questions.map((question) => {
                  const qNo = question.question || question.q_no;
                  const selected = qNo === activeQuestion;
                  return (
                    <button key={qNo} type="button" onClick={() => selectQuestion(question)} aria-pressed={selected}
                      className={`min-h-20 border p-3 text-left transition-colors ${selected ? "border-[var(--accent)] bg-[color:var(--accent)]/[0.06]" : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.04]"}`}>
                      <div className="flex items-start justify-between gap-3"><span className="font-mono text-xs text-[color:var(--accent)]">{qNo}</span><span className="font-display text-xl">{question.mark}/{question.max_mark}</span></div>
                      <div className="mt-2 text-xs text-muted-foreground">Pages {(question.pages || []).join(", ")} · {question.rubric || "Criterion recorded"}</div>
                    </button>
                  );
                })}
              </div>
              {selectedQuestion && (
                <div className="mt-4 border-l-2 border-[var(--accent)] bg-black/20 p-4">
                  <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">Selected evidence map</div>
                  <div className="mt-2 flex flex-wrap gap-2">{(selectedQuestion.pages || []).map((page, index) => <button key={page} type="button" onClick={() => setActivePage(String(page))} className="min-h-11 border border-white/[0.1] bg-white/[0.03] px-3 font-mono text-xs transition-colors hover:border-[var(--accent)]">P{page} · {selectedQuestion.regions?.[index] || "Mapped region"}</button>)}</div>
                  <p className="mt-3 text-xs text-muted-foreground">Awarded against <span className="font-mono text-foreground">{selectedQuestion.rubric}</span>. Evaluator identity and internal model scores are intentionally excluded.</p>
                </div>
              )}
            </article>
          </section>

          <section className="relative z-20 grid gap-5 xl:grid-cols-[1.12fr_0.88fr]">
            <form onSubmit={submitAppeal} className="glass-strong rounded-2xl p-5 sm:p-6" aria-labelledby="appeal-heading">
              <div className="flex items-start gap-3"><FileSearch className="mt-1 h-5 w-5 text-[color:var(--accent)]" aria-hidden="true" /><div><h2 id="appeal-heading" className="font-display text-2xl">Request evidence-based re-evaluation</h2><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Question, page, rubric and manifest evidence are attached automatically. The reviewer receives a blind case.</p></div></div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="appeal-question" className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Question</label>
                  <select id="appeal-question" value={activeQuestion} onChange={(event) => { const question = passport.questions.find((item) => (item.question || item.q_no) === event.target.value); if (question) selectQuestion(question); }} className="mt-2 min-h-12 w-full border border-white/[0.1] bg-black/30 px-3 text-base outline-none focus:border-[var(--accent)]">
                    {passport.questions.map((question) => { const qNo = question.question || question.q_no; return <option key={qNo} value={qNo}>{qNo} · {question.mark}/{question.max_mark}</option>; })}
                  </select>
                </div>
                <div>
                  <label htmlFor="appeal-page" className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Exact page</label>
                  <select id="appeal-page" value={activePage} onChange={(event) => setActivePage(event.target.value)} className="mt-2 min-h-12 w-full border border-white/[0.1] bg-black/30 px-3 text-base outline-none focus:border-[var(--accent)]">
                    {appealPages.map((page) => <option key={page} value={page}>Page {page}</option>)}
                  </select>
                </div>
              </div>
              <div className="mt-4">
                <label htmlFor="issue-category" className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Issue category</label>
                <select id="issue-category" value={category} onChange={(event) => setCategory(event.target.value)} className="mt-2 min-h-12 w-full border border-white/[0.1] bg-black/30 px-3 text-base outline-none focus:border-[var(--accent)]">{ISSUE_CATEGORIES.map((issue) => <option key={issue}>{issue}</option>)}</select>
              </div>
              <div className="mt-4">
                <label htmlFor="candidate-note" className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Candidate note <span className="normal-case tracking-normal">(optional)</span></label>
                <textarea id="candidate-note" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-2 w-full border border-white/[0.1] bg-black/30 px-3 py-3 text-base leading-relaxed outline-none focus:border-[var(--accent)]" placeholder="Describe what appears wrong on this exact page" />
              </div>
              <div className="mt-4 flex items-start gap-3 border border-white/[0.08] bg-black/20 p-3"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-verified" aria-hidden="true" /><p className="text-xs leading-relaxed text-muted-foreground">The evidence packet includes only this candidate’s authorized record. Evaluator identities and internal AI scores are never disclosed.</p></div>
              <button type="submit" disabled={submitting} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 bg-[var(--accent)] px-5 text-sm font-semibold text-background transition-colors hover:bg-foreground disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />} Submit with evidence packet
              </button>

              {receipt && (
                <div className="mt-5 border border-verified/30 bg-verified/[0.07] p-4" role="status">
                  <div className="flex items-center gap-2 text-verified"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /><span className="font-mono text-[10px] uppercase tracking-[0.14em]">Appeal received</span></div>
                  <div className="mt-2 font-mono text-xs">{receipt.appeal_id} · {receipt.evidence_receipt || "Evidence sealed"}</div>
                  <p className="mt-1 text-xs text-muted-foreground">{receipt.sla || "Decision due within the published service window."}</p>
                </div>
              )}
            </form>

            <article className="glass rounded-2xl p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4"><div><div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" /><h2 className="font-display text-2xl">Appeal timeline</h2></div><p className="mt-1 text-xs text-muted-foreground">Track status, service window and final outcome.</p></div><StatusPill status={(passport.appeals || []).some((appeal) => appeal.status === "submitted") ? "flagged" : "verified"} label={`${passport.appeals?.length || 0} request${passport.appeals?.length === 1 ? "" : "s"}`} /></div>
              {(passport.appeals || []).length === 0 ? (
                <div className="mt-5 border border-dashed border-white/[0.12] p-8 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-verified" aria-hidden="true" /><p className="mt-3 text-sm text-muted-foreground">No re-evaluation requests on this result.</p></div>
              ) : (
                <ol className="mt-5 space-y-3">
                  {passport.appeals.map((appeal, index) => {
                    const resolved = appeal.status === "resolved" || appeal.status === "decided";
                    return (
                      <li key={appeal.appeal_id || index} className="border border-white/[0.08] bg-white/[0.02] p-4">
                        <div className="flex items-start justify-between gap-3"><div><div className="font-mono text-xs">{appeal.appeal_id}</div><div className="mt-1 text-xs text-muted-foreground">{appeal.question} · Page {appeal.page} · {appeal.category}</div></div><StatusPill status={resolved ? "verified" : "flagged"} label={appeal.status} /></div>
                        <div className="mt-3 flex items-start gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${resolved ? "bg-verified" : "bg-flagged"}`} /><div><div className="text-xs font-semibold">{appeal.sla || "Within published SLA"}</div>{appeal.outcome && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{appeal.outcome}</p>}</div></div>
                      </li>
                    );
                  })}
                </ol>
              )}
              <div className="mt-5 flex items-start gap-3 border-l-2 border-[var(--accent)] bg-white/[0.025] p-3"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--accent)]" aria-hidden="true" /><p className="text-xs leading-relaxed text-muted-foreground">Submitting a request never lowers a mark automatically. Any change requires a fresh authorized review and a before/after receipt.</p></div>
            </article>
          </section>

          <footer className="relative z-20 flex flex-col gap-3 border-t border-white/[0.08] pt-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between"><span className="inline-flex items-center gap-2"><Fingerprint className="h-4 w-4 text-[color:var(--accent)]" aria-hidden="true" />Watermark · {watermark}</span><button onClick={() => loadPassport(passport.candidate_code)} className="inline-flex min-h-11 items-center justify-center gap-2 border border-white/[0.1] px-4 font-semibold text-foreground transition-colors hover:bg-white/[0.04]"><RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh evidence receipt</button></footer>
        </div>
      )}
    </div>
  );
}
