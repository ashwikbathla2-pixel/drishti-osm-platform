import { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck, BookOpenCheck, BrainCircuit, Cpu, KeyRound, LockKeyhole,
  RefreshCw, Scale, ScanSearch, ServerCog, ShieldCheck, TriangleAlert,
} from "lucide-react";
import PageHeader from "../components/PageHeader";
import ScanBeam from "../components/ScanBeam";
import { fetchAiConfig, fetchDevices } from "../lib/api";

const SAFE_DEFAULT = {
  checker_model: "gemini-3.6-flash", verifier_model: "gemini-3.1-pro-preview",
  verifier_provider: "gemini", verifier_independence: "blind_different_model_same_vendor",
  provider: "deterministic_demo", thinking_level: "high",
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
    verifier_role: "Subject Head (HOD)", verifier_practice_standard_years: 40,
    verifier_is_role_calibration: true,
    human_final_authority: true,
  },
};

function Status({ ready, children }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] ${
      ready ? "border-verified/30 bg-verified/10 text-verified" : "border-accent/30 bg-accent/10 text-accent"
    }`}>
      <span className={`h-1.5 w-1.5 rounded-full ${ready ? "bg-verified" : "bg-accent"}`} />
      {children}
    </span>
  );
}

function Spec({ icon: Icon, label, value }) {
  return (
    <div className="min-h-[88px] rounded-xl border border-white/[0.07] bg-black/20 p-4">
      <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">
        <Icon className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> {label}
      </p>
      <p className="mt-3 break-words font-mono text-sm text-foreground">{value}</p>
    </div>
  );
}

export default function Settings() {
  const [config, setConfig] = useState(SAFE_DEFAULT);
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [ai, stations] = await Promise.allSettled([fetchAiConfig(), fetchDevices()]);
    if (ai.status === "fulfilled") setConfig(ai.value);
    else setError("Live model status is unavailable. The safe offline policy is shown.");
    if (stations.status === "fulfilled") setDevices(stations.value);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const profile = config.examiner_profile || SAFE_DEFAULT.examiner_profile;
  const calibration = config.calibration_pack || SAFE_DEFAULT.calibration_pack;
  const checkerReady = Boolean(config.checker_configured ?? config.configured);
  const verifierReady = Boolean(config.verifier_configured);

  return (
    <div className="space-y-8">
      <PageHeader stage="Control Panel" title="Examiner Intelligence"
        description="A sealed CBSE examiner policy: independent evidence reads, rubric citations, abstention on uncertainty, and human-only final marks." />
      <ScanBeam />

      <section className="glass-strong relative overflow-hidden rounded-2xl p-5 sm:p-7" aria-live="polite">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-accent/[0.08] blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap gap-2">
              <Status ready={checkerReady}>{checkerReady ? "Gemini connected" : "Fresh API key required"}</Status>
              <Status ready={verifierReady}>{verifierReady ? "Verifier connected" : "Human quorum fallback"}</Status>
            </div>
            <h2 className="mt-5 font-display text-2xl text-foreground sm:text-3xl">{config.checker_model}</h2>
            <p className="mt-2 max-w-2xl font-sans text-sm leading-6 text-muted-foreground">
              {checkerReady
                ? "Google’s first-party reader is active with the versioned CBSE examiner profile."
                : "The policy is loaded and deterministic demo mode remains active until a new server-side key is added."}
            </p>
          </div>
          <button type="button" onClick={load} disabled={loading}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 font-mono text-[10px] uppercase tracking-[0.16em] transition-colors hover:border-accent/40 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh status
          </button>
        </div>
        {error && <p className="relative mt-5 flex gap-2 rounded-xl border border-accent/20 bg-accent/[0.06] p-3 text-sm text-accent">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </p>}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <section className="glass rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div><p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">Reader A · Checker</p>
              <h2 className="mt-2 font-display text-xl">Live evidence engine</h2></div>
            <Cpu className="h-7 w-7 text-accent" aria-hidden="true" />
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Spec icon={BrainCircuit} label="Thinking" value={`${config.thinking_level || "high"} · rubric reasoning`} />
            <Spec icon={ScanSearch} label="Scan fidelity" value={`${config.media_resolution || "high"} resolution`} />
            <Spec icon={BookOpenCheck} label="Official calibration" value={`${calibration.prompt_example_count || 10} cases · ${calibration.source_count || 6} CBSE sources`} />
            <Spec icon={ServerCog} label="API contract" value="Stable v1 · strict JSON" />
            <Spec icon={LockKeyhole} label="Credentials" value="Server-only · never returned" />
            <Spec icon={Scale} label="Final authority" value="Authorized evaluator only" />
          </div>
        </section>

        <section className="glass rounded-2xl p-5 sm:p-6">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">Examiner profile</p>
          <div className="mt-5 flex items-center gap-4">
            <div className="rounded-xl border border-accent/25 bg-accent/10 p-3"><BadgeCheck className="h-6 w-6 text-accent" /></div>
            <div><h2 className="font-display text-xl">{profile.board} {profile.class_level}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{profile.subject}</p></div>
          </div>
          <div className="mt-6 space-y-3 border-y border-white/[0.07] py-4 font-mono text-xs">
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Profile</span><span>{profile.profile_version}</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Evidence schema</span><span className="text-verified">ENFORCED</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Method</span><span>OFFICIAL FEW-SHOT</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Model answers</span><span>{(calibration.official_model_answer_years || []).join(" · ")}</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Gold holdout</span><span>{calibration.held_out_case_count || 6} CASES</span></p>
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="glass rounded-2xl p-5 sm:p-6">
          <div className="flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-verified" />
            <div><p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Reader B · Verifier</p>
              <h2 className="mt-1 font-display text-lg">{config.verifier_model}</h2>
              <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.15em] text-accent">
                {profile.verifier_role || "Subject Head (HOD)"} · {profile.verifier_practice_standard_years || 40}+ year practice standard
              </p></div></div>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Reader B sees only the original script and rubric. Its veteran-HOD standard is a calibrated review policy, not a claim that AI has a personal career. A collision creates human adjudication; marks are never averaged or auto-uploaded.
          </p>
          <p className="mt-4 rounded-xl border border-white/[0.07] bg-black/20 p-4 font-mono text-[10px] uppercase tracking-[0.15em]">
            {verifierReady ? "Independent quorum available" : "One reader never pretends to be a quorum"}
          </p>
        </section>

        <section className="glass rounded-2xl p-5 sm:p-6">
          <div className="flex items-center gap-3"><KeyRound className="h-5 w-5 text-accent" />
            <div><p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Safe activation</p>
              <h2 className="mt-1 font-display text-lg">Server-side key only</h2></div></div>
          <ol className="mt-5 space-y-3 text-sm leading-6 text-muted-foreground">
            <li><span className="mr-3 font-mono text-accent">01</span>Revoke any key pasted into chat or source code.</li>
            <li><span className="mr-3 font-mono text-accent">02</span>Create a fresh key and add it only to <code className="text-foreground">backend/.env</code>.</li>
            <li><span className="mr-3 font-mono text-accent">03</span>Restart the backend; the key is never displayed here.</li>
          </ol>
        </section>
      </div>

      <section className="glass rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-3"><ServerCog className="h-5 w-5 text-accent" />
          <div><p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Infrastructure</p>
            <h2 className="mt-1 font-display text-lg">Devices & stations</h2></div></div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {devices.map((device) => <div key={device.device_id} className="rounded-xl border border-white/[0.07] bg-black/20 p-4">
            <div className="flex justify-between gap-4"><div><p className="text-sm">{device.name}</p>
              <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground">{device.type}</p></div>
              <span className={`font-mono text-[9px] uppercase tracking-[0.15em] ${device.status === "online" ? "text-verified" : "text-flagged"}`}>● {device.status}</span>
            </div></div>)}
          {!loading && !devices.length && <p className="rounded-xl border border-white/[0.07] p-4 text-sm text-muted-foreground">No station heartbeat data yet.</p>}
        </div>
      </section>
    </div>
  );
}
