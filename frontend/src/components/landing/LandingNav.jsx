import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Menu, X } from "lucide-react";

const LINKS = [
  { label: "Features", href: "#features", id: "features" },
  { label: "How It Works", href: "#how", id: "how" },
];

export function LandingNav() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(null);

  // Scroll-spy: light the link whose section occupies the reading band.
  useEffect(() => {
    const sections = LINKS.map((link) => document.getElementById(link.id)).filter(Boolean);
    if (!sections.length) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(entry.target.id);
        });
      },
      { rootMargin: "-40% 0px -55% 0px" }
    );
    sections.forEach((section) => io.observe(section));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="landing-glass-nav glass-nav fixed inset-x-0 top-0 z-40 grid min-h-[68px] grid-cols-[1fr_auto_1fr] items-center px-7 py-3 sm:px-8" data-testid="landing-nav">
      <button onClick={() => navigate("/")} className="group flex min-h-11 items-center justify-self-start rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-[#050508]" data-testid="nav-brand" aria-label="Drishti home">
        <span className="font-display text-[28px] leading-none tracking-[-0.035em]">
          <span className="text-foreground">Drish</span><span className="font-display-italic text-accent">ti</span>
        </span>
      </button>

      <nav className="hidden items-center gap-9 md:flex" aria-label="Primary navigation">
        {LINKS.map((link) => (
          <a
            key={link.id}
            href={link.href}
            aria-current={active === link.id ? "true" : undefined}
            className={`relative inline-flex min-h-11 items-center font-display text-[15px] transition-colors duration-300 after:absolute after:bottom-2 after:left-0 after:h-px after:w-full after:origin-left after:bg-accent/70 after:transition-transform after:duration-300 after:ease-expo after:content-[''] ${
              active === link.id
                ? "text-foreground after:scale-x-100"
                : "text-muted-foreground hover:text-foreground after:scale-x-0 hover:after:scale-x-100"
            }`}
          >
            {link.label}
          </a>
        ))}
      </nav>

      <button
        onClick={() => navigate("/login")}
        data-testid="nav-open-console"
        className="nav-glass-cta group hidden min-h-11 items-center justify-center gap-2 justify-self-end rounded-full px-5 py-2 font-display text-[15px] transition-all duration-300 ease-expo active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-[#050508] md:inline-flex"
      >
        Open Console
        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden="true" />
      </button>

      <button
        className="nav-glass-icon col-start-3 grid min-h-11 min-w-11 place-items-center justify-self-end rounded-xl text-foreground transition-colors duration-300 hover:text-accent active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:hidden"
        onClick={() => setOpen((value) => !value)}
        data-testid="nav-burger"
        aria-label={open ? "Close navigation" : "Open navigation"}
        aria-expanded={open}
      >
        {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: reduce ? 0 : 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="nav-mobile-glass absolute left-0 right-0 top-full mt-3 flex flex-col gap-1 overflow-hidden rounded-2xl p-5 md:hidden"
          >
            <div className="scan-beam mb-2" aria-hidden="true" />
            {LINKS.map((link) => (
              <a
                key={link.id}
                href={link.href}
                onClick={() => setOpen(false)}
                className="min-h-11 flex items-center rounded-lg px-2 font-sans text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground hover:bg-white/[0.04]"
              >
                {link.label}
              </a>
            ))}
            <button
              onClick={() => navigate("/login")}
              className="nav-glass-cta group mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2.5 font-display text-[15px] transition-all duration-300 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Open Console
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

export default LandingNav;
