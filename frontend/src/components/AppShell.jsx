import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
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
  const user = getCurrentUser();
  const visibleNav = NAV.filter((item) => !item.roles || item.roles.includes(user?.role));
  const homePath = user?.role === "candidate" ? "/dashboard/passport" : "/dashboard";
  const switchRole = () => { clearToken(); navigate("/login"); };

  return (
    <div className="flex h-full flex-col" style={{ background: "rgba(3,3,3,0.85)", backdropFilter: "blur(40px) saturate(1.8)" }}>
      <div className="px-5 pt-6 pb-4">
        <button onClick={() => { navigate(homePath); onNavigate && onNavigate(); }} className="flex min-h-11 items-center gap-2.5" data-testid="shell-brand">
          <span className="grid place-items-center h-8 w-8 rounded-lg bg-accent/15 border border-accent/30">
            <ShieldCheck className="h-4 w-4 text-accent" />
          </span>
          <span className="font-display text-xl leading-none">Drishti <span className="text-accent">OSM</span></span>
        </button>
      </div>
      <nav className="relative px-3 flex-1 overflow-y-auto pb-4" aria-label="OSM workspace">
        {visibleNav.map((n, index) => (
          <div key={n.to}>
          {n.section && <div className={`px-3 font-mono uppercase tracking-[0.2em] text-[9px] text-muted-foreground ${index ? "mt-5" : "mt-1"} mb-2`}>{n.section}</div>}
          <NavLink to={n.to} end={n.end} onClick={() => onNavigate && onNavigate()}
            data-testid={`nav-${n.label.toLowerCase().replace(/\s/g, "-")}`}
            className={({ isActive }) =>
              `relative flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 transition-colors duration-200 ${
                isActive ? "text-foreground" : "text-sidebar-foreground hover:text-foreground"
              }`}>
            {({ isActive }) => (
              <>
                <span className={`grid place-items-center h-7 w-7 rounded-lg border transition-colors duration-300 ${
                  isActive ? "bg-accent text-[#050505] border-accent" : "bg-white/[0.02] border-white/[0.06]"
                }`}>
                  <n.icon className="h-4 w-4" />
                </span>
                <span className="font-sans text-[13px]">{n.label}</span>
              </>
            )}
          </NavLink>
          </div>
        ))}
      </nav>

      <div className="p-3">
        <div className="rounded-2xl glass p-3" data-testid="identity-card">
          {user ? (
            <>
              <div className="font-display text-lg leading-tight">{user.name}</div>
              <div className="font-mono uppercase tracking-[0.2em] text-[9px] text-muted-foreground mt-0.5">
                {ROLE_LABEL[user.role] || user.role}
              </div>
              <button onClick={switchRole} data-testid="switch-role"
                className="mt-3 w-full flex items-center justify-center gap-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] transition-colors py-2 font-mono uppercase tracking-[0.15em] text-[10px]">
                <LogOut className="h-3.5 w-3.5" /> Switch role
              </button>
            </>
          ) : (
            <button onClick={() => navigate("/login")} className="font-sans text-sm text-accent">Sign in — who are you?</button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AppShell() {
  const [open, setOpen] = useState(false);
  return (
    <div className="grain app-grid min-h-screen bg-background">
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
          <span className="font-display text-xl leading-none">Drishti <span className="text-accent">OSM</span></span>
        </div>
        <button onClick={() => setOpen(true)} data-testid="mobile-menu" aria-label="Open workspace menu" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-white/[0.06]"><Menu className="h-5 w-5" /></button>
      </div>

      {open && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 border-r border-white/[0.06]">
            <button onClick={() => setOpen(false)} aria-label="Close workspace menu" className="absolute top-4 right-4 z-10 grid h-11 w-11 place-items-center rounded-lg hover:bg-white/[0.06]"><X className="h-5 w-5" /></button>
            <Rail onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <main id="workspace-main" tabIndex="-1" className="lg:pl-64">
        <div className="mx-auto max-w-7xl px-6 sm:px-10 py-8 sm:py-12">
          <Outlet />
        </div>
      </main>
      <FilmGrain />
    </div>
  );
}
