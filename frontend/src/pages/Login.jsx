import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ScanLine, GraduationCap, ShieldCheck, Settings2, Loader2, ArrowLeft, BadgeCheck, Check } from "lucide-react";
import { login } from "../lib/api";
import { ROLE_CARDS } from "../lib/data";
import ScanBeam from "../components/ScanBeam";
import FilmGrain from "../components/FilmGrain";
import { toast } from "sonner";

const ICONS = { ScanLine, GraduationCap, ShieldCheck, Settings2, BadgeCheck };
const EASE = [0.16, 1, 0.3, 1];

export default function Login() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [loadingRole, setLoadingRole] = useState(null);
  const [grantedRole, setGrantedRole] = useState(null);
  const cardRefs = useRef([]);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const pick = async (roleId) => {
    if (loadingRole) return;
    setLoadingRole(roleId);
    try {
      await login(roleId);
      // Brief confirmation beat before the workspace opens.
      setGrantedRole(roleId);
      timerRef.current = setTimeout(() => {
        navigate(roleId === "candidate" ? "/dashboard/passport" : "/dashboard");
      }, reduce ? 0 : 350);
    } catch (e) {
      toast.error("Could not open the demo workspace. Please try again.");
      setLoadingRole(null);
    }
  };

  // Arrow-key navigation across the credential grid (2 columns >= sm).
  const onGridKeyDown = (e) => {
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    const cards = cardRefs.current.filter(Boolean);
    const index = cards.indexOf(document.activeElement);
    if (index === -1) return;
    e.preventDefault();
    const cols = window.matchMedia("(min-width: 640px)").matches ? 2 : 1;
    let next = index;
    if (e.key === "ArrowRight") next = index + 1;
    if (e.key === "ArrowLeft") next = index - 1;
    if (e.key === "ArrowDown") next = index + cols;
    if (e.key === "ArrowUp") next = index - cols;
    if (next < 0 || next >= cards.length) return;
    cards[next].focus();
  };

  return (
    <div className="relative min-h-screen grid place-items-center bg-background app-grid px-6 py-12 overflow-hidden">
      <div className="absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute left-1/2 top-1/3 -translate-x-1/2 h-[560px] w-[560px] rounded-full bg-accent/10 blur-[140px]" />
        <div className="absolute right-[12%] bottom-[8%] h-[320px] w-[320px] rounded-full bg-accent/[0.05] blur-[120px]" />
      </div>

      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : 0.6, ease: EASE }}
        className="w-full max-w-3xl rounded-3xl glass-strong p-7 sm:p-10 shadow-[inset_0_1px_0_rgba(230,192,117,0.08),0_40px_120px_-40px_rgba(0,0,0,0.8)]"
        data-testid="login-card"
      >
        <button
          onClick={() => navigate("/")}
          data-testid="login-back"
          className="group min-h-11 inline-flex items-center gap-2 rounded-full text-sm text-muted-foreground hover:text-foreground transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-[#050508]"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-0.5" /> Back to overview
        </button>

        <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent/10 px-3 py-1.5 font-mono uppercase tracking-[0.14em] text-[9px] text-accent">
          <ShieldCheck className="h-3.5 w-3.5" /> Drishti OSM · Live product demo
        </div>

        <h1 className="font-display tracking-tight text-[clamp(2.6rem,6vw,3.6rem)] leading-[1.05] mt-6">
          Who are <span className="font-display-italic text-accent">you</span>?
        </h1>
        <p className="font-sans text-base text-muted-foreground mt-4 max-w-2xl leading-relaxed">
          Explore the controls each evaluation stakeholder needs. No password is required for this demonstration.
        </p>

        <ScanBeam className="mt-8" />

        <motion.div
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.07, delayChildren: reduce ? 0 : 0.15 } } }}
          className="grid sm:grid-cols-2 gap-4 mt-8"
          onKeyDown={onGridKeyDown}
        >
          {ROLE_CARDS.map((r, index) => {
            const Icon = ICONS[r.icon];
            const granted = grantedRole === r.id;
            const loading = loadingRole === r.id && !granted;
            const dimmed = loadingRole && loadingRole !== r.id;
            return (
              <motion.button
                key={r.id}
                ref={(el) => { cardRefs.current[index] = el; }}
                onClick={() => pick(r.id)}
                disabled={!!loadingRole}
                data-testid={`role-${r.id}`}
                variants={{
                  hidden: reduce ? { opacity: 0 } : { opacity: 0, y: 18 },
                  show: { opacity: 1, y: 0, transition: { duration: reduce ? 0 : 0.55, ease: EASE } },
                }}
                whileHover={reduce || loadingRole ? undefined : { y: -4 }}
                whileTap={reduce || loadingRole ? undefined : { scale: 0.97 }}
                transition={{ duration: 0.25, ease: EASE }}
                className={`group relative min-h-[180px] overflow-hidden text-left rounded-2xl border p-5 transition-[border-color,background-color,box-shadow,opacity] duration-300 ease-expo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-[#050508] motion-reduce:transition-none ${
                  granted
                    ? "border-accent/60 bg-accent/[0.07] shadow-[inset_0_1px_0_rgba(230,192,117,0.16),0_0_44px_-8px_rgba(230,192,117,0.35)]"
                    : "border-white/[0.09] bg-white/[0.03] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-accent/40 hover:bg-accent/[0.04] hover:shadow-[inset_0_1px_0_rgba(230,192,117,0.1),0_18px_44px_-18px_rgba(230,192,117,0.28)]"
                } ${dimmed ? "opacity-50" : ""} disabled:cursor-default`}
              >
                <div className="flex items-start justify-between">
                  <div className={`grid place-items-center h-11 w-11 rounded-xl border transition-colors duration-300 ${granted ? "bg-accent/20 border-accent/50" : "bg-accent/10 border-accent/25 group-hover:bg-accent/15 group-hover:border-accent/40"}`}>
                    <Icon className="h-5 w-5 text-accent" />
                  </div>
                  <span className="font-mono uppercase tracking-[0.2em] text-[9px] text-muted-foreground/50 metric-number">ID 0{index + 1}</span>
                </div>
                <div className="mt-4 font-display text-2xl tracking-tight">{r.name}</div>
                <p className="font-sans text-sm text-muted-foreground mt-2 leading-relaxed">{r.who}</p>
                <div className="mt-3 min-h-[18px]">
                  {loading && (
                    <span className="inline-flex items-center gap-2 text-accent font-mono uppercase tracking-[0.14em] text-[9px]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Verifying credential
                    </span>
                  )}
                  {granted && (
                    <span className="inline-flex items-center gap-2 text-verified font-mono uppercase tracking-[0.14em] text-[9px]">
                      <Check className="h-3.5 w-3.5" /> Access granted
                    </span>
                  )}
                </div>
                <span className="pointer-events-none absolute inset-x-5 bottom-0 scan-beam opacity-0 transition-opacity duration-300 group-hover:opacity-100" aria-hidden="true" />
              </motion.button>
            );
          })}
        </motion.div>
      </motion.div>

      <FilmGrain />
    </div>
  );
}
