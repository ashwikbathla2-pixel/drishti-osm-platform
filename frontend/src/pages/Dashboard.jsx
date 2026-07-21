import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle, ArrowUpRight, BarChart3, BookOpenCheck, CheckCircle2,
  ChevronRight, Clock3, Download, EyeOff, FileWarning, Fingerprint,
  Gauge, ScanSearch, Scale, ShieldCheck, Sparkles, Users,
} from "lucide-react";
import { toast } from "sonner";

const risks = [
  { id: "DL12-BST-09482", issue: "Q.18 · evidence conflict", subject: "Business Studies", risk: 92, age: "08m", tone: "critical" },
  { id: "RJ04-ECO-12773", issue: "Page 11 likely duplicated", subject: "Economics", risk: 88, age: "12m", tone: "critical" },
  { id: "UP18-ACC-22091", issue: "Evaluator drift +1.8σ", subject: "Accountancy", risk: 76, age: "19m", tone: "warn" },
  { id: "KL07-ENG-00842", issue: "Low-confidence handwriting", subject: "English Core", risk: 64, age: "24m", tone: "warn" },
];

const drift = [
  { name: "A. Sharma", value: 94, delta: "+0.1", state: "Stable" },
  { name: "N. Banerjee", value: 88, delta: "−0.3", state: "Stable" },
  { name: "M. Khan", value: 71, delta: "+1.8", state: "Calibrate" },
  { name: "P. Nair", value: 91, delta: "+0.2", state: "Stable" },
];

const safeguards = [
  [ScanSearch, "ScriptDNA + AnswerMap", "12 page defects blocked", "/dashboard/scan"],
  [EyeOff, "Blind Evidence Twin", "Human-first lock active", "/dashboard/marking"],
  [BarChart3, "MarkerGuard", "1 calibration due", "/dashboard/guardian"],
  [Scale, "Risk Moderation", "18 human decisions due", "/dashboard/moderation"],
  [BookOpenCheck, "Rubric Time Machine", "BST-2026-v3 active", "/dashboard/rubrics"],
  [Fingerprint, "Candidate Proof", "Appeal evidence ready", "/dashboard/passport"],
];

function Metric({ icon: Icon, label, value, meta, tone = "verified" }) {
  const colors = tone === "flagged" ? "text-flagged bg-flagged/10 border-flagged/20" : tone === "blue" ? "text-blue-300 bg-blue-400/10 border-blue-400/20" : "text-verified bg-verified/10 border-verified/20";
  return (
    <div className="rounded-2xl glass p-5 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono uppercase tracking-[0.13em] text-[9px] text-muted-foreground">{label}</span>
        <span className={`grid place-items-center h-8 w-8 rounded-lg border ${colors}`}><Icon className="h-4 w-4" /></span>
      </div>
      <div className="mt-4 font-display text-3xl metric-number truncate">{value}</div>
      <div className={`mt-2 text-xs ${tone === "flagged" ? "text-flagged" : "text-muted-foreground"}`}>{meta}</div>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState("All risk");
  const [reviewed, setReviewed] = useState([]);
  const filtered = useMemo(() => filter === "All risk" ? risks : risks.filter((r) => filter === "Critical" ? r.tone === "critical" : r.tone === "warn"), [filter]);

  const exportReport = () => {
    const rows = ["bundle,issue,subject,risk,queue_age", ...risks.map((r) => `${r.id},\"${r.issue}\",${r.subject},${r.risk},${r.age}`)];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "drishti-integrity-report.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success("Integrity report exported");
  };

  const review = (id) => {
    setReviewed((items) => items.includes(id) ? items : [...items, id]);
    toast.success(`${id} opened in moderator workspace`);
    navigate("/dashboard/moderation");
  };

  return (
    <div className="space-y-6" data-testid="control-tower">
      <header className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-5">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-verified/20 bg-verified/10 px-3 py-1.5 font-mono uppercase tracking-[0.13em] text-[9px] text-verified">
            <span className="h-1.5 w-1.5 rounded-full bg-verified animate-pulse-dot" /> All regions operational
          </div>
          <h1 className="font-display text-3xl sm:text-4xl mt-4">National Evaluation Control Tower</h1>
          <p className="font-sans text-muted-foreground mt-2 max-w-2xl">One evidence chain from scanned page to final mark, moderation decision and candidate review.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
            <div className="font-mono uppercase tracking-[0.13em] text-[9px] text-muted-foreground">Demo snapshot</div>
            <div className="text-sm font-semibold mt-0.5">Live seeded run · 14:32 IST</div>
          </div>
          <button onClick={exportReport} className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-accent text-background font-semibold px-5 py-3 hover:bg-[#ffd078] transition-colors">
            <Download className="h-4 w-4" /> Export integrity report
          </button>
        </div>
      </header>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Metric icon={BookOpenCheck} label="Evaluated today" value="1,84,320" meta="↑ 8.4% vs daily plan" />
        <Metric icon={ScanSearch} label="Page integrity" value="99.94%" meta="112 pages held before allocation" tone="blue" />
        <Metric icon={Scale} label="Priority deviations" value="73" meta="18 require moderator action" tone="flagged" />
        <Metric icon={Clock3} label="Median turnaround" value="18m 42s" meta="Within 22-minute service target" />
      </div>

      <section className="grid 2xl:grid-cols-[1.35fr_.65fr] gap-5">
        <div className="rounded-2xl glass overflow-hidden">
          <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/[0.08]">
            <div>
              <div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-flagged" /><h2 className="font-display text-xl">Risk-ranked intervention queue</h2></div>
              <p className="text-sm text-muted-foreground mt-1">Material cases ordered by marks impact, confidence and age.</p>
            </div>
            <div className="flex gap-2" role="group" aria-label="Filter risk queue">
              {["All risk", "Critical", "Watch"].map((item) => (
                <button key={item} onClick={() => setFilter(item)} aria-pressed={filter === item}
                  className={`min-h-10 rounded-lg px-3 text-xs font-semibold transition-colors ${filter === item ? "bg-accent text-background" : "bg-white/[0.04] text-muted-foreground hover:text-foreground"}`}>
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className="border-b border-white/[0.07] text-left font-mono uppercase tracking-[0.13em] text-[9px] text-muted-foreground">
                  <th className="px-6 py-3 font-normal">Bundle</th><th className="px-4 py-3 font-normal">Risk signal</th><th className="px-4 py-3 font-normal">Risk</th><th className="px-4 py-3 font-normal">Age</th><th className="px-6 py-3 font-normal text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id} className={`border-b last:border-b-0 border-white/[0.06] hover:bg-white/[0.025] ${reviewed.includes(item.id) ? "opacity-55" : ""}`}>
                    <td className="px-6 py-4"><div className="font-mono text-xs">{item.id}</div><div className="text-xs text-muted-foreground mt-1">{item.subject}</div></td>
                    <td className="px-4 py-4 text-sm"><span className="inline-flex items-center gap-2">{item.tone === "critical" ? <FileWarning className="h-4 w-4 text-rejected" /> : <Gauge className="h-4 w-4 text-flagged" />}{item.issue}</span></td>
                    <td className="px-4 py-4"><div className="w-24 h-2 rounded-full bg-white/[0.07] overflow-hidden"><div className={`h-full rounded-full ${item.tone === "critical" ? "bg-rejected" : "bg-flagged"}`} style={{ width: `${item.risk}%` }} /></div><div className="font-mono text-[9px] mt-1 text-muted-foreground">{item.risk}/100</div></td>
                    <td className="px-4 py-4 font-mono text-xs text-muted-foreground">{item.age}</td>
                    <td className="px-6 py-4 text-right"><button onClick={() => review(item.id)} className="min-h-10 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold hover:border-accent/40 hover:text-accent transition-colors">{reviewed.includes(item.id) ? "Opened" : "Review"}<ChevronRight className="h-3.5 w-3.5" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl glass p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div><h2 className="font-display text-xl">Integrity pulse</h2><p className="text-sm text-muted-foreground mt-1">Last 15 minutes</p></div>
            <ShieldCheck className="h-5 w-5 text-verified" />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {[["Scans held", "112"], ["Duplicates caught", "08"], ["Rubric impact", "47"], ["Ledger seals", "18,421"]].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3"><div className="font-display text-xl metric-number">{v}</div><div className="text-xs text-muted-foreground mt-1">{k}</div></div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-verified/20 bg-verified/[0.06] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-verified"><CheckCircle2 className="h-4 w-4" /> No silent-failure conditions</div>
            <p className="text-xs text-muted-foreground mt-2 leading-relaxed">Submission gates are active across all 428 evaluation centres in this demo dataset.</p>
          </div>
        </div>
      </section>

      <section className="grid xl:grid-cols-[.95fr_1.05fr] gap-5">
        <div className="rounded-2xl glass p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div><div className="flex items-center gap-2"><Users className="h-4 w-4 text-blue-300" /><h2 className="font-display text-xl">Evaluator drift radar</h2></div><p className="text-sm text-muted-foreground mt-1">Agreement against calibration samples.</p></div>
            <button onClick={() => toast.success("Calibration sample assigned to M. Khan")} className="min-h-10 rounded-lg border border-white/10 px-3 text-xs font-semibold hover:text-accent hover:border-accent/30">Assign calibration</button>
          </div>
          <div className="mt-6 space-y-4">
            {drift.map((e) => (
              <div key={e.name} className="grid grid-cols-[94px_1fr_58px] sm:grid-cols-[120px_1fr_80px] items-center gap-3">
                <div><div className="text-sm font-semibold">{e.name}</div><div className={`text-[10px] ${e.state === "Calibrate" ? "text-flagged" : "text-muted-foreground"}`}>{e.state} · {e.delta}σ</div></div>
                <div className="h-2.5 rounded-full bg-white/[0.06] overflow-hidden"><div className={`h-full rounded-full ${e.state === "Calibrate" ? "bg-flagged" : "bg-blue-400"}`} style={{ width: `${e.value}%` }} /></div>
                <div className="font-mono text-xs text-right">{e.value}%</div>
              </div>
            ))}
          </div>
          <div className="mt-5 pt-4 border-t border-white/[0.07] text-xs text-muted-foreground flex items-center gap-2"><Sparkles className="h-3.5 w-3.5 text-accent" /> Drift considers question difficulty and cohort—not raw averages alone.</div>
        </div>

        <div className="rounded-2xl glass p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div><div className="flex items-center gap-2"><Fingerprint className="h-4 w-4 text-accent" /><h2 className="font-display text-xl">Evidence ledger</h2></div><p className="text-sm text-muted-foreground mt-1">Recent tamper-evident evaluation events.</p></div>
            <button onClick={() => navigate("/dashboard/history")} className="min-h-10 inline-flex items-center gap-1.5 text-xs font-semibold text-accent">View ledger <ArrowUpRight className="h-3.5 w-3.5" /></button>
          </div>
          <div className="mt-5 space-y-1">
            {[
              ["14:31:48", "DL12-BST-09482", "Risk case routed · Q.18", "7fa2…c19e"],
              ["14:31:41", "MH09-ACC-54210", "Human marks committed", "9b03…4d71"],
              ["14:31:36", "RJ04-ECO-12773", "Duplicate page hold", "3ca8…f026"],
              ["14:31:28", "KL07-ENG-00842", "Rubric v4 verified", "45de…a804"],
            ].map(([time, id, event, hash]) => (
              <div key={`${time}-${id}`} className="grid grid-cols-[64px_1fr_auto] gap-3 items-center rounded-xl px-3 py-3 hover:bg-white/[0.03]">
                <span className="font-mono text-[10px] text-muted-foreground">{time}</span>
                <div className="min-w-0"><div className="font-mono text-[10px] truncate">{id}</div><div className="text-xs text-muted-foreground truncate mt-0.5">{event}</div></div>
                <span className="font-mono text-[9px] text-verified">{hash}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-2xl glass p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div><h2 className="font-display text-xl">Six safeguards, one connected workflow</h2><p className="text-sm text-muted-foreground mt-1">Every control is active in this demonstration workspace.</p></div>
          <span className="inline-flex items-center gap-2 text-xs text-verified"><CheckCircle2 className="h-4 w-4" /> 6 of 6 operational</span>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-5">
          {safeguards.map(([Icon, title, status, route]) => (
            <button key={title} onClick={() => navigate(route)} className="min-h-20 text-left rounded-xl border border-white/[0.08] bg-white/[0.025] p-4 hover:border-accent/35 hover:bg-accent/[0.04] transition-colors flex items-start gap-3">
              <span className="grid place-items-center h-9 w-9 rounded-lg bg-accent/10 text-accent shrink-0"><Icon className="h-4 w-4" /></span>
              <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted-foreground mt-1">{status}</span></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
