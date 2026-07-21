import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ScanLine, GraduationCap, ShieldCheck, Settings2, Loader2, ArrowLeft, BadgeCheck } from "lucide-react";
import { login } from "../lib/api";
import { ROLE_CARDS } from "../lib/data";
import { toast } from "sonner";

const ICONS = { ScanLine, GraduationCap, ShieldCheck, Settings2, BadgeCheck };

export default function Login() {
  const navigate = useNavigate();
  const [loadingRole, setLoadingRole] = useState(null);

  const pick = async (roleId) => {
    setLoadingRole(roleId);
    try {
      await login(roleId);
      navigate(roleId === "candidate" ? "/dashboard/passport" : "/dashboard");
    } catch (e) {
      toast.error("Could not open the demo workspace. Please try again.");
      setLoadingRole(null);
    }
  };

  return (
    <div className="relative min-h-screen grid place-items-center bg-background app-grid px-6 py-12 overflow-hidden">
      <div className="absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-1/3 -translate-x-1/2 h-[560px] w-[560px] rounded-full bg-accent/10 blur-[140px]" />
      </div>

      <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="w-full max-w-3xl rounded-3xl glass-strong p-7 sm:p-10" data-testid="login-card">
        <button onClick={() => navigate("/")} className="min-h-11 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"><ArrowLeft className="h-4 w-4" /> Back to overview</button>
        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent/10 px-3 py-1.5 font-mono uppercase tracking-[0.14em] text-[9px] text-accent">
          <ShieldCheck className="h-3.5 w-3.5" /> Drishti OSM · Live product demo
        </div>
        <h1 className="font-display text-4xl sm:text-5xl mt-5">Choose your workspace</h1>
        <p className="font-sans text-base text-muted-foreground mt-3 max-w-2xl leading-relaxed">
          Explore the controls each evaluation stakeholder needs. No password is required for this demonstration.
        </p>

        <motion.div initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.1 } } }} className="grid sm:grid-cols-2 gap-4 mt-8">
          {ROLE_CARDS.map((r) => {
            const Icon = ICONS[r.icon];
            const loading = loadingRole === r.id;
            return (
              <motion.button key={r.id} onClick={() => pick(r.id)} disabled={!!loadingRole}
                data-testid={`role-${r.id}`} variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }}
                className="group relative min-h-[180px] overflow-hidden text-left rounded-2xl border border-white/[0.09] bg-white/[0.03] p-5 hover:border-accent/40 hover:bg-accent/[0.04] transition-colors duration-200 disabled:opacity-60">
                <div className="grid place-items-center h-11 w-11 rounded-xl bg-accent/10 border border-accent/25"><Icon className="h-5 w-5 text-accent" /></div>
                <div className="mt-4 font-display text-xl">{r.name}</div>
                <p className="font-sans text-sm text-muted-foreground mt-2 leading-relaxed">{r.who}</p>
                {loading && <div className="mt-3 flex items-center gap-2 text-accent font-mono uppercase tracking-[0.14em] text-[9px]"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Opening workspace</div>}
              </motion.button>
            );
          })}
        </motion.div>
      </motion.div>
    </div>
  );
}
