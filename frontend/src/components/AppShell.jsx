import { useState, useId } from "react";
import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ShieldCheck, LayoutDashboard, ScanLine, PenLine, Scale, History, Settings,
  Menu, X, LogOut, Activity, BookMarked, BadgeCheck,
} from "lucide-react";
import { getCurrentUser, clearToken } from "../lib/api";
import FilmGrain from "./FilmGrain";

const NAV = [
  { to: "/dashboard", label: "Control Tower", icon: LayoutDashboard, end: true, section: "Command", roles: ["scan_operator", "evaluator", "moderator", "admin"] },
  { to: "/dashboard/scan", label: "Scan Intelligence", icon: ScanLine, section: "OSM workflow", roles: ["scan_operator", "moderator", "admin"] },
  { to: "/dashboard/marking", label: "Blind Evaluation", icon: PenLine, roles: ["evaluator", "moderator", "admin"] },
  { to: "/dashboard/moderation", label: "Moderation Studio", icon: Scale, roles: ["moderator", "admin"] },
  { to: "/dashboard/guardian", label: "Evaluator Guardian", icon: Activity, roles: ["evaluator", "moderator", "admin"] },
  { to: "/dashboard/rubrics", label: "Rubric Lab", icon: BookMarked, roles: ["moderator", "admin"] },
  { to: "/dashboard/passport", label: "Candidate Passport", icon: BadgeCheck, roles: ["candidate", "moderator", "admin"] },
  { to: "/dashboard/history", label: "Evidence Ledger", icon: History, section: "Governance", roles: ["moderator", "admin"] },
  { to: "/dashboard/settings", label: "System Controls", icon: Settings, roles: ["admin"] },
];

const ROLE_LABEL = {
  scan_operator: "Scan Operator", evaluator: "Evaluator",
  moderator: "Moderator", admin: "Administrator", candidate: "Candidate",
};

function Rail({ onNavigate }) {
  const navigate = useNavigate();
  const railId = useId();
  const reduce = useReducedMotion();
  const user = getCurrentUser();
  const visibleNav = NAV.filter((item) => !item.roles || item.roles.includes(user?.role));
  const homePath = user?.role === "candidate" ? "/dashboard/passport" : "/dashboard";
  const switchRole = () => { clearToken(); navigate("/login"); };

  return (
    <div className="forensic-rail flex h-full w-full flex-col">
      <div className="px-5 pt-6 pb-4">
        <div className="mb-4 flex items-center justify-between border-b border-accent/15 pb-2 font-mono text-[8px] uppercase tracking-[0.24em] text-muted-foreground">
          <span>Secure workspace</span>
          <span className="text-verified">Live</span>
        </div>
        <button onClick={() => { navigate(homePath); onNavigate && onNavigate(); }} className="group flex min-h-11 items-center gap-2.5" data-testid="shell-brand">
          <span className="grid place-items-center h-8 w-8 bg-accent/15 border border-accent/30 transition-all duration-300 ease-expo group-hover:border-accent/60 group-hover:shadow-glow-gold">
            <ShieldCheck className="h-4 w-4 text-accent" />
          </span>
          <span>
            <span className="block font-display text-xl leading-none tracking-tight">Drishti <span className="text-accent">OSM</span></span>
            <span className="mt-1 block font-mono text-[7px] uppercase tracking-[.27em] text-muted-foreground">Evidence infrastructure</span>
          </span>
        </button>
      </div>
      <div className="mx-5 scan-beam opacity-60" aria-hidden="true" />
      <nav className="relative px-3 flex-1 overflow-y-auto pt-3 pb-4" aria-label="OSM workspace">
        {visibleNav.map((n, index) => (
          <div key={n.to}>
          {n.section && (
            <div className={`px-3 font-mono uppercase tracking-[0.24em] text-[9px] text-muted-foreground/80 ${index ? "mt-6" : "mt-1"} mb-2`}>
              {n.section}
            </div>
          )}
          <NavLink to={n.to} end={n.end} onClick={() => onNavigate && onNavigate()}
            data-testid={`nav-${n.label.toLowerCase().replace(/\s/g, "-")}`}
            className={({ isActive }) =>
              `forensic-nav-link group relative flex min-h-11 items-center gap-3 px-3 py-2 transition-colors duration-200 ${
                isActive ? "text-foreground" : "text-sidebar-foreground hover:text-foreground"
              }`}>
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId={`${railId}-active`}
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 480, damping: 42 }}
                    className="absolute inset-0 border border-accent/20 bg-accent/[0.06]"
                    aria-hidden="true"
                  >
                    <span className="absolute left-0 top-0 h-full w-[2px] bg-accent shadow-[0_0_10px_rgba(230,192,117,0.65)]" />
                  </motion.span>
                )}
                <span className={`relative z-10 grid place-items-center h-7 w-7 border transition-all duration-300 ease-expo ${
                  isActive
                    ? "bg-accent text-[#050505] border-accent shadow-[0_0_16px_-4px_rgba(230,192,117,0.55)]"
                    : "bg-white/[0.02] border-white/[0.06] group-hover:border-accent/25 group-hover:bg-white/[0.04]"
                }`}>
                  <n.icon className="h-4 w-4" />
                </span>
                <span className="relative z-10 font-sans text-[13px] transition-transform duration-200 ease-expo group-hover:translate-x-0.5">{n.label}</span>
              </>
            )}
          </NavLink>
          </div>
        ))}
      </nav>

      <div className="p-3">
        <div className="operational-panel p-3.5" data-testid="identity-card">
          {user ? (
            <>
              <div className="font-mono uppercase tracking-[0.24em] text-[8px] text-accent/70 mb-1.5">Signed in as</div>
              <div className="font-display text-lg leading-tight tracking-tight">{user.name}</div>
              <div className="font-mono uppercase tracking-[0.2em] text-[9px] text-muted-foreground mt-1">
                {ROLE_LABEL[user.role] || user.role}
              </div>
              <div className="hairline my-3" aria-hidden="true" />
              <button onClick={switchRole} data-testid="switch-role"
                className="pressable w-full flex items-center justify-center gap-2 border border-white/[0.08] bg-white/[0.025] py-2 font-mono uppercase tracking-[0.15em] text-[10px] transition-all duration-200 ease-expo hover:border-accent/30 hover:bg-white/[0.06] hover:text-foreground">
                <LogOut className="h-3.5 w-3.5" /> Switch role
              </button>
            </>
          ) : (
            <button onClick={() => navigate("/login")} className="font-sans text-sm text-accent transition-colors duration-200 hover:text-foreground">Sign in — who are you?</button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AppShell() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const reduce = useReducedMotion();

  return (
    <div className="forensic-field grain app-grid min-h-screen bg-background">
      <a href="#workspace-main" className="skip-link">Skip to workspace</a>
      {/* desktop rail */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 border-r border-white/[0.06] z-30">
        <Rail />
      </aside>

      {/* mobile top bar */}
      <div className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-5 py-4 glass-nav">
        <div className="flex items-center gap-2.5">
          <span className="grid place-items-center h-8 w-8 rounded-lg bg-accent/15 border border-accent/30">
            <ShieldCheck className="h-4 w-4 text-accent" />
          </span>
          <span className="font-display text-xl leading-none tracking-tight">Drishti <span className="text-accent">OSM</span></span>
        </div>
        <button onClick={() => setOpen(true)} data-testid="mobile-menu" aria-label="Open workspace menu"
          className="pressable grid h-11 w-11 place-items-center rounded-lg border border-transparent transition-colors duration-200 hover:border-white/10 hover:bg-white/[0.06]">
          <Menu className="h-5 w-5" />
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div key="mobile-drawer" className="lg:hidden fixed inset-0 z-50" initial={false} animate={{}} exit={{}}>
            <motion.div
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.2 }}
              onClick={() => setOpen(false)}
            />
            <motion.div
              className="absolute inset-y-0 left-0 w-72 border-r border-white/[0.06] shadow-elev-3"
              initial={reduce ? { opacity: 0 } : { x: -32, opacity: 0 }}
              animate={reduce ? { opacity: 1 } : { x: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { x: -32, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.26, ease: [0.16, 1, 0.3, 1] }}
            >
              <button onClick={() => setOpen(false)} aria-label="Close workspace menu"
                className="pressable absolute top-4 right-4 z-10 grid h-11 w-11 place-items-center rounded-lg transition-colors duration-200 hover:bg-white/[0.06]">
                <X className="h-5 w-5" />
              </button>
              <Rail onNavigate={() => setOpen(false)} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pointer-events-none fixed left-64 right-0 top-0 z-20 hidden h-7 items-center justify-between border-b border-accent/10 bg-[#050508]/95 px-6 font-mono text-[8px] uppercase tracking-[.23em] text-muted-foreground lg:flex" aria-hidden="true">
        <span>Evidence-linked on-screen marking</span>
        <span className="text-accent/65">Human authority enforced / Audit chain sealed</span>
      </div>

      <main id="workspace-main" tabIndex="-1" className="lg:pl-64 lg:pt-7">
        <div className="mx-auto max-w-7xl px-6 sm:px-10 py-8 sm:py-10">
          <motion.div
            key={location.pathname}
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          >
            <Outlet />
          </motion.div>
        </div>
      </main>
      <FilmGrain />
    </div>
  );
}
