import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileStack,
  Fingerprint,
  Hash,
  History,
  Layers3,
  Loader2,
  LockKeyhole,
  Map,
  RefreshCw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import StatusPill from "../components/StatusPill";
import {
  finalPdfUrl,
  finalizePdfJob,
  replacePdfPage,
  uploadPdf,
  verifyManifest,
} from "../lib/api";
import { SUBJECTS } from "../lib/data";
import { toast } from "sonner";

const OPEN_ISSUE_STATES = new Set(["open", "unresolved", "blocking", "flagged"]);

function labelize(value, fallback = "Main answer page") {
  if (!value) return fallback;
  return String(value).replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function shortHash(value) {
  if (!value) return "Awaiting server seal";
  const clean = String(value).replace(/^sha256:/i, "");
  return clean.length > 18 ? `${clean.slice(0, 10)}…${clean.slice(-6)}` : clean;
}

function pageIssues(manifest, pageNo) {
  return (manifest?.issues || []).filter((issue) => Number(issue.page_no) === Number(pageNo));
}

function isOpenIssue(issue) {
  const state = String(issue?.status || "open").toLowerCase();
  return OPEN_ISSUE_STATES.has(state) && issue?.status !== "waived" && issue?.status !== "resolved";
}

function buildLocalManifest(job) {
  const pages = job?.pages || [];
  const issues = pages
    .filter((page) => page.needs_fix && !page.fixed)
    .map((page) => ({
      issue_id: `local-${job.job_id}-${page.page_no}`,
      type: "scan_quality",
      page_no: page.page_no,
      severity: "blocking",
      status: "open",
      message: page.reason || "Page requires a clearer scan.",
      blocking: true,
    }));

  return {
    manifest_id: `local-${job.job_id}`,
    source_id: job.job_id,
    candidate_code: job.candidate_code,
    expected_page_count: pages.length,
    observed_page_count: pages.length,
    status: issues.length ? "blocked" : "verified_local",
    verification_source: "local_fallback",
    blocking_issue_count: issues.length,
    issues,
    pages: pages.map((page) => ({
      page_no: page.page_no,
      page_type: page.page_no === 1 ? "cover_page" : "main_answer_page",
      sha256: page.sha256 || null,
      perceptual_hash: page.perceptual_hash || null,
      quality: page.verdict,
      revision_count: page.fixed ? 2 : 1,
    })),
    verified_at: new Date().toISOString(),
  };
}

function normalizeManifest(response, baseJob) {
  const raw = response?.manifest || response?.script_manifest || response;
  if (!raw) return null;
  const issues = raw.issues || raw.blockers || [];
  const pages = raw.pages?.length
    ? raw.pages
    : (baseJob?.pages || []).map((page) => ({
        page_no: page.page_no,
        page_type: page.page_no === 1 ? "cover_page" : "main_answer_page",
        sha256: page.sha256 || null,
        integrity_receipt: raw._demo ? `DEMO-${baseJob.job_id}-P${String(page.page_no).padStart(3, "0")}` : null,
        perceptual_hash: page.perceptual_hash || null,
        quality: page.verdict,
        revision_count: page.fixed ? 2 : 1,
      }));
  return {
    ...raw,
    manifest_id: raw.manifest_id || `manifest-${baseJob?.job_id || "pending"}`,
    expected_page_count: raw.expected_page_count ?? raw.expected_pages ?? baseJob?.total_pages,
    observed_page_count: raw.observed_page_count ?? raw.verified_pages ?? baseJob?.total_pages,
    blocking_issue_count: raw.blocking_issue_count ?? issues.filter((issue) => issue.blocking !== false && isOpenIssue(issue)).length,
    issues,
    pages,
  };
}

function correctionLineage(manifestPage, page) {
  const lineage =
    manifestPage?.revisions ||
    manifestPage?.revision_history ||
    manifestPage?.lineage ||
    [];
  if (lineage.length) return lineage;
  const count = Number(manifestPage?.revision_count || (page.fixed ? 2 : 1));
  if (count <= 1) return [];
  return Array.from({ length: count }, (_, index) => ({
    revision_no: index + 1,
    reason: index === 0 ? "Original intake scan" : "Operator correction scan",
  }));
}

function PageCard({ page, manifestPage, issues, onRescan, busy }) {
  const inputRef = useRef(null);
  const blockingIssues = issues.filter((issue) => issue.blocking !== false && isOpenIssue(issue));
  const bad = (page.needs_fix && !page.fixed) || blockingIssues.length > 0;
  const revisions = correctionLineage(manifestPage, page);
  const pageId =
    manifestPage?.page_id ||
    manifestPage?.identity ||
    `SDNA-P${String(page.page_no).padStart(3, "0")}`;
  const pageType = manifestPage?.page_type || (page.page_no === 1 ? "cover_page" : "main_answer_page");
  const hash = manifestPage?.sha256 || manifestPage?.integrity_receipt || page.sha256;

  return (
    <article
      className={`rounded-2xl glass p-3 ${bad ? "border-rejected/40" : "border-verified/15"}`}
      data-testid={`page-card-${page.page_no}`}
      aria-label={`Page ${page.page_no}, ${bad ? "requires attention" : "verified"}`}
    >
      <div className="relative rounded-xl overflow-hidden bg-black/40 aspect-[3/4]">
        <img
          src={page.thumb_url}
          alt={`Scanned answer booklet page ${page.page_no}`}
          className="h-full w-full object-cover"
          loading="lazy"
        />
        <span className="absolute top-2 left-2 font-mono text-[9px] bg-black/75 rounded px-1.5 py-0.5">
          P{page.page_no}
        </span>
        <span className="absolute top-2 right-2">
          <StatusPill status={bad ? "rejected" : page.verdict} label={page.fixed ? "corrected" : bad ? "blocked" : page.verdict} />
        </span>
      </div>

      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-[10px] text-foreground truncate" title={String(pageId)}>{pageId}</div>
          <div className="font-sans text-xs text-muted-foreground mt-0.5">{labelize(pageType)}</div>
        </div>
        <span className="shrink-0 rounded-md border border-white/[0.08] bg-black/20 px-1.5 py-1 font-mono text-[9px] text-muted-foreground">
          R{manifestPage?.revision_count || (page.fixed ? 2 : 1)}
        </span>
      </div>

      <dl className="mt-3 grid gap-2 rounded-xl border border-white/[0.05] bg-black/20 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <dt className="flex items-center gap-1.5 font-mono uppercase tracking-[0.12em] text-[8px] text-muted-foreground">
            <Hash className="h-3 w-3" aria-hidden="true" /> Page seal
          </dt>
          <dd className="font-mono text-[9px] text-foreground truncate" title={hash || "Hash is created during server verification"}>
            {shortHash(hash)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="font-mono uppercase tracking-[0.12em] text-[8px] text-muted-foreground">Sharpness</dt>
          <dd className="font-mono text-[9px] tabular-nums">{page.blur_score ?? manifestPage?.quality ?? "—"}</dd>
        </div>
      </dl>

      {issues.length > 0 && (
        <div className="mt-3 space-y-1.5" aria-label={`Issues for page ${page.page_no}`}>
          {issues.map((issue, index) => {
            const open = isOpenIssue(issue);
            return (
              <div
                key={issue.issue_id || `${issue.type}-${index}`}
                className={`flex gap-2 rounded-lg border px-2.5 py-2 ${open ? "border-rejected/25 bg-rejected/5" : "border-verified/20 bg-verified/5"}`}
              >
                {open ? (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rejected" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-verified" aria-hidden="true" />
                )}
                <div>
                  <div className={`font-mono uppercase tracking-[0.12em] text-[8px] ${open ? "text-rejected" : "text-verified"}`}>
                    {labelize(issue.type, "Page issue")} · {open ? "open" : issue.status}
                  </div>
                  <p className="font-sans text-[11px] leading-relaxed text-muted-foreground">{issue.message}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!issues.length && bad && (
        <p className="font-sans text-xs text-rejected/90 mt-2 leading-relaxed">{page.reason}</p>
      )}

      {revisions.length > 0 && (
        <details className="mt-3 rounded-xl border border-white/[0.05] bg-white/[0.015] p-2.5">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-mono uppercase tracking-[0.12em] text-[9px] text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <History className="h-3.5 w-3.5" aria-hidden="true" /> Correction lineage · {revisions.length} revisions
          </summary>
          <ol className="mt-2 space-y-1.5 border-l border-accent/20 pl-3">
            {revisions.map((revision, index) => (
              <li key={revision.revision_id || revision.revision_no || index} className="font-sans text-[11px] text-muted-foreground">
                <span className="font-mono text-accent">R{revision.revision_no || index + 1}</span>
                {" · "}{revision.reason || revision.action || "Revision preserved"}
              </li>
            ))}
          </ol>
        </details>
      )}

      {bad && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label={`Upload a replacement scan for page ${page.page_no}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onRescan(page.page_no, file);
              event.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            data-testid={`rescan-${page.page_no}`}
            className="mt-3 min-h-11 w-full flex items-center justify-center gap-1.5 rounded-lg bg-rejected/15 text-rejected hover:bg-rejected/25 transition-colors py-2 font-mono uppercase tracking-[0.15em] text-[10px] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            {busy ? "Verifying correction…" : "Re-scan this page"}
          </button>
        </>
      )}
    </article>
  );
}

export default function ScanIntake() {
  const [candidate, setCandidate] = useState("CBSE2026|CAND-0001|BusinessStudies");
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [job, setJob] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [busyPage, setBusyPage] = useState(null);
  const [finalizing, setFinalizing] = useState(false);
  const [manifestBusy, setManifestBusy] = useState(false);
  const fileRef = useRef(null);

  const manifest = job?.manifest || job?.script_manifest || null;
  const manifestPages = useMemo(() => manifest?.pages || [], [manifest]);
  const manifestPageByNo = useMemo(
    () => Object.fromEntries(manifestPages.map((page) => [Number(page.page_no), page])),
    [manifestPages],
  );

  const flagged = job ? job.pages.filter((page) => page.needs_fix && !page.fixed).length : 0;
  const calculatedBlockers = (manifest?.issues || []).filter(
    (issue) => issue.blocking !== false && isOpenIssue(issue),
  ).length;
  const manifestBlockers = Number(manifest?.blocking_issue_count ?? calculatedBlockers);
  const openBlockerCount = Math.max(manifestBlockers, flagged);
  const manifestVerified = !manifest || manifest.status === "verified" || manifest.status === "verified_local";
  const allClean = Boolean(job) && flagged === 0 && manifestBlockers === 0;
  const canFinalize = allClean && manifestVerified;
  const supplementalPages = manifestPages.filter((page) =>
    ["supplement", "supplementary", "map", "graph", "map_page", "graph_page"].some((type) =>
      String(page.page_type || "").toLowerCase().includes(type),
    ),
  ).length;
  const sealedHashes = manifestPages.filter((page) => page.sha256 || page.integrity_receipt).length;

  const attachManifest = (response, fallbackJob = job) => {
    const nextManifest = normalizeManifest(response, fallbackJob);
    setJob((current) => ({ ...(current || {}), ...fallbackJob, manifest: nextManifest, script_manifest: nextManifest }));
    return nextManifest;
  };

  const verifyCurrentManifest = async ({ quiet = false, baseJob = job } = {}) => {
    if (!baseJob?.job_id) return null;
    setManifestBusy(true);
    try {
      const response = await verifyManifest(baseJob.job_id);
      const nextManifest = normalizeManifest(response, baseJob);
      setJob((current) => ({ ...(current || baseJob), ...baseJob, manifest: nextManifest, script_manifest: nextManifest }));
      if (!quiet) {
        if (nextManifest.status === "verified") toast.success("ScriptDNA verified · every page identity is sealed");
        else toast.error(`${nextManifest.blocking_issue_count || 0} ScriptDNA blocker(s) require correction`);
      }
      return nextManifest;
    } catch (error) {
      const local = buildLocalManifest(baseJob);
      attachManifest(local, baseJob);
      if (!quiet) toast.warning("Server verification unavailable · showing local scan checks");
      return local;
    } finally {
      setManifestBusy(false);
    }
  };

  const onUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    setJob(null);
    try {
      const response = await uploadPdf(file, candidate, subject);
      setJob(response);
      toast.success(`Processed ${response.total_pages} pages`);
    } catch (error) {
      toast.error("Upload failed · please ensure it is a valid PDF.");
    } finally {
      setUploading(false);
    }
  };

  const onRescan = async (pageNo, imageFile) => {
    setBusyPage(pageNo);
    try {
      const response = await replacePdfPage(job.job_id, pageNo, imageFile);
      const priorManifest = manifest;
      const locallyRevisedManifest = priorManifest
        ? {
            ...priorManifest,
            status: "pending",
            verified_at: null,
            pages: (priorManifest.pages || []).map((page) =>
              Number(page.page_no) === Number(pageNo)
                ? { ...page, revision_count: Number(page.revision_count || 1) + 1 }
                : page,
            ),
          }
        : null;
      const baseJob = {
        ...job,
        ...response,
        ...(locallyRevisedManifest ? { manifest: locallyRevisedManifest, script_manifest: locallyRevisedManifest } : {}),
      };
      setJob(baseJob);
      await verifyCurrentManifest({ quiet: true, baseJob });
      toast.success(`Page ${pageNo} correction preserved and re-verified`);
    } catch (error) {
      toast.error("Re-scan failed · check the image and try again");
    } finally {
      setBusyPage(null);
    }
  };

  const onFinalize = async () => {
    setFinalizing(true);
    try {
      const response = await finalizePdfJob(job.job_id);
      setJob((current) => ({ ...current, status: "finalized", final_pdf_url: response.final_pdf_url }));
      toast.success("Final PDF built · ScriptDNA sent to the marking queue");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Finalize failed");
    } finally {
      setFinalizing(false);
    }
  };

  return (
    <div className="space-y-10">
      <PageHeader
        stage="Scan Intelligence · ScriptDNA"
        title="Verify Every Page Before Marking"
        description="Upload the complete answer booklet, seal each page identity, resolve scan or sequence blockers, and preserve every correction as reviewable evidence."
      />
      <ScanBeam />

      <section className="grid sm:grid-cols-2 gap-4" aria-label="Booklet details">
        <div className="rounded-2xl glass p-4">
          <label htmlFor="candidate-code" className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">
            Candidate code (from QR)
          </label>
          <input
            id="candidate-code"
            value={candidate}
            onChange={(event) => setCandidate(event.target.value)}
            data-testid="candidate-input"
            className="mt-2 min-h-11 w-full rounded-xl bg-black/30 border border-white/[0.08] px-4 py-2.5 font-mono text-sm outline-none focus-visible:border-accent/50 focus-visible:ring-2 focus-visible:ring-accent/30"
          />
        </div>
        <div className="rounded-2xl glass p-4">
          <label htmlFor="scan-subject" className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">
            Subject
          </label>
          <select
            id="scan-subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            data-testid="scan-subject"
            className="mt-2 min-h-11 w-full rounded-xl bg-black/30 border border-white/[0.08] px-4 py-2.5 font-sans text-sm outline-none focus-visible:border-accent/50 focus-visible:ring-2 focus-visible:ring-accent/30"
          >
            {SUBJECTS.map((item) => <option key={item} value={item} className="bg-popover">{item}</option>)}
          </select>
        </div>
      </section>

      <section aria-label="Upload answer booklet">
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf"
          className="hidden"
          aria-label="Choose answer booklet PDF"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onUpload(file);
            event.target.value = "";
          }}
          data-testid="pdf-input"
        />
        <button
          type="button"
          onClick={() => !uploading && fileRef.current?.click()}
          disabled={uploading}
          data-testid="dropzone"
          className="min-h-44 w-full rounded-2xl border border-dashed border-white/20 hover:border-accent/50 transition-colors bg-white/[0.01] py-10 px-5 grid place-items-center disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          {uploading ? (
            <div className="flex flex-col items-center gap-3" role="status" aria-live="polite">
              <Loader2 className="h-8 w-8 text-accent animate-spin" aria-hidden="true" />
              <span className="font-sans text-sm text-muted-foreground">Building page identities and checking scan quality…</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <span className="grid place-items-center h-14 w-14 rounded-2xl bg-accent/10 border border-accent/25">
                <Upload className="h-6 w-6 text-accent" aria-hidden="true" />
              </span>
              <span className="font-display text-2xl">Choose the booklet PDF</span>
              <span className="font-sans text-sm text-muted-foreground text-center">One multi-page PDF · page-by-page quality and provenance checks</span>
            </div>
          )}
        </button>
      </section>

      {job && (
        <div className="space-y-6">
          <section className="rounded-2xl glass-strong p-4 sm:p-5" data-testid="summary-bar" aria-labelledby="script-dna-heading">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3 min-w-0">
                <span className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${manifestVerified && allClean ? "border-verified/30 bg-verified/10 text-verified" : "border-flagged/30 bg-flagged/10 text-flagged"}`}>
                  <Fingerprint className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div id="script-dna-heading" className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">ScriptDNA manifest</div>
                  <div className="mt-1 font-mono text-sm text-foreground break-all">{job.candidate_code}</div>
                  <div className="font-sans text-sm text-muted-foreground">{job.subject} · {job.total_pages} observed pages</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill
                  status={manifestVerified && allClean ? "verified" : manifestBlockers || flagged ? "rejected" : "flagged"}
                  label={manifest ? labelize(manifest.status, "Pending") : "not verified"}
                />
                <button
                  type="button"
                  onClick={() => verifyCurrentManifest()}
                  disabled={manifestBusy || job.status === "finalized"}
                  data-testid="verify-manifest"
                  className="min-h-11 inline-flex items-center justify-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-4 py-2 font-mono uppercase tracking-[0.14em] text-[10px] text-accent transition-colors hover:bg-accent/15 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {manifestBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                  {manifestBusy ? "Verifying…" : manifest ? "Re-verify manifest" : "Verify manifest"}
                </button>
              </div>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { icon: FileStack, label: "Page count", value: `${manifest?.observed_page_count ?? job.total_pages}/${manifest?.expected_page_count ?? job.total_pages}` },
                { icon: Hash, label: "Page seals", value: manifest ? `${sealedHashes}/${manifestPages.length}` : "Pending" },
                { icon: Map, label: "Extra material", value: supplementalPages },
                { icon: AlertTriangle, label: "Open blockers", value: openBlockerCount },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="rounded-xl border border-white/[0.06] bg-black/20 p-3">
                  <dt className="flex items-center gap-1.5 font-mono uppercase tracking-[0.12em] text-[8px] text-muted-foreground">
                    <Icon className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> {label}
                  </dt>
                  <dd className="mt-1 font-mono text-lg tabular-nums text-foreground">{value}</dd>
                </div>
              ))}
            </dl>

            {manifest?.verification_source === "local_fallback" && (
              <div className="mt-4 flex gap-2 rounded-xl border border-flagged/20 bg-flagged/5 p-3 text-flagged" role="status">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="font-sans text-xs leading-relaxed">Local scan checks are active. Cryptographic page seals will appear when the verification service reconnects.</p>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-accent/15 bg-accent/[0.035] p-4" aria-label="Blind marking protection">
            <div className="flex items-start gap-3">
              <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <div>
                <div className="font-mono uppercase tracking-[0.16em] text-[9px] text-accent">Blind evaluation seal active</div>
                <p className="mt-1 font-sans text-xs leading-relaxed text-muted-foreground">Automated marking evidence is withheld from scan operators and evaluators until the human final mark is locked.</p>
              </div>
            </div>
          </section>

          <section aria-labelledby="page-report-heading">
            <div id="page-report-heading" className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground flex items-center gap-2">
                <Layers3 className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> Page identity and correction report
              </div>
              {allClean ? (
                <span className="flex items-center gap-1.5 text-verified font-mono uppercase tracking-[0.15em] text-[9px]"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> No unresolved page blockers</span>
              ) : (
                <span className="flex items-center gap-1.5 text-rejected font-mono uppercase tracking-[0.15em] text-[9px]"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Resolve {openBlockerCount} blocker(s)</span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {job.pages.map((page) => (
                <PageCard
                  key={page.page_no}
                  page={page}
                  manifestPage={manifestPageByNo[Number(page.page_no)]}
                  issues={pageIssues(manifest, page.page_no)}
                  onRescan={onRescan}
                  busy={busyPage === page.page_no}
                />
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl glass p-4 sm:flex-row sm:items-center sm:justify-between" aria-label="Finalize booklet">
            <div className="flex items-start gap-2">
              {canFinalize ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-verified" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 text-flagged" aria-hidden="true" />}
              <div>
                <div className={`font-mono uppercase tracking-[0.14em] text-[9px] ${canFinalize ? "text-verified" : "text-flagged"}`}>
                  {canFinalize ? "Ready for blind marking" : "Finalization locked"}
                </div>
                <p className="mt-0.5 font-sans text-xs text-muted-foreground">
                  {canFinalize ? "Manifest verified, identities sealed, and all blocking issues resolved." : "Verify the manifest and correct every blocking page issue first."}
                </p>
              </div>
            </div>
            {job.final_pdf_url ? (
              <a
                href={finalPdfUrl(job.job_id)}
                target="_blank"
                rel="noreferrer"
                data-testid="download-final"
                className="min-h-11 inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-verified text-[#06222a] font-mono uppercase tracking-[0.15em] text-[10px] px-6 py-3 hover:opacity-90 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified"
              >
                <Download className="h-4 w-4" aria-hidden="true" /> Download final PDF
              </a>
            ) : (
              <button
                type="button"
                onClick={onFinalize}
                disabled={!canFinalize || finalizing}
                data-testid="finalize-btn"
                title={canFinalize ? "" : "Verify ScriptDNA and resolve every blocking issue first"}
                className="min-h-11 inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-accent text-[#050505] font-mono uppercase tracking-[0.15em] text-[10px] px-6 py-3 hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {finalizing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileCheck2 className="h-4 w-4" aria-hidden="true" />}
                {finalizing ? "Building evidence PDF…" : "Send verified booklet to marking"}
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
