import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useInView, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Activity,
  BadgeCheck,
  BookOpenCheck,
  Check,
  Scale,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Dither from "../components/landing/Dither";
import LandingNav from "../components/landing/LandingNav";
import HeroScanner from "../components/landing/HeroScanner";
import SpotlightCard from "../components/landing/SpotlightCard";
import PipelineStrip from "../components/landing/PipelineStrip";
import ScanBeam from "../components/ScanBeam";
import FilmGrain from "../components/FilmGrain";

const EASE = [0.16, 1, 0.3, 1];

const FEATURES = [
  { icon: ScanSearch, tag: "Scan provenance", signal: "24 / 24 pages traced", title: "ScriptDNA + AnswerMap", text: "Detects missing, blurred, duplicated or misplaced pages and maps every response to its exact evidence region." },
  { icon: ShieldCheck, tag: "Independent judgment", signal: "Human remains final", title: "Blind Evidence Twin", text: "Keeps both machine reads hidden until the evaluator commits marks, then reveals page-level and rubric-level evidence." },
  { icon: Activity, tag: "Evaluator integrity", signal: "Adaptive seed control", title: "MarkerGuard", text: "Uses calibration seeds, drift signals and targeted back-reading to protect consistency without medical profiling." },
  { icon: Scale, tag: "Human intervention", signal: "Every risk explained", title: "Risk Moderation", text: "Routes only the answers that need attention using scan, marking and confidence signals—not one blunt threshold." },
  { icon: BookOpenCheck, tag: "Scheme lineage", signal: "No silent recalculation", title: "Rubric Time Machine", text: "Versions every scheme clarification and reopens only the affected answers for blind human review." },
  { icon: BadgeCheck, tag: "Candidate evidence", signal: "Appeal-ready proof", title: "Candidate Proof Passport", text: "Connects the final result to its page manifest, rubric version, correction trail and precise re-evaluation request." },
];

const HERO_METRICS = [
  { value: 12, suffix: "", label: "Integrity checks / page" },
  { value: 2, suffix: "", label: "Independent reads" },
  { value: 100, suffix: "%", label: "Evidence-linked marks" },
];

const TICKER_ITEMS = [
  "Script lineage verified",
  "AI advice never auto-posts",
  "Human decision remains sovereign",
  "Every correction hash-sealed",
];

const PROTOCOL = [
  ["01", "Human locks", "Evaluator marks first, without machine anchoring."],
  ["02", "Checker reads", "First model cites exact page and rubric evidence."],
  ["03", "Verifier tests", "Second model reads independently and exposes collisions."],
  ["04", "Human authorizes", "Only the evaluator decides the official upload."],
];

const fadeUp = (reduce) => ({
  hidden: reduce ? { opacity: 0 } : { opacity: 0, y: 28 },
  show: { opacity: 1, y: 0, transition: { duration: reduce ? 0 : 0.8, ease: EASE } },
});

const lineReveal = (reduce) => ({
  hidden: reduce ? { opacity: 0 } : { y: "115%" },
  show: reduce
    ? { opacity: 1, transition: { duration: 0 } }
    : { y: 0, transition: { duration: 0.9, ease: EASE } },
});

function CountUp({ value, suffix = "", duration = 1.4 }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-20px" });
  const [display, setDisplay] = useState(reduce ? value : 0);

  useEffect(() => {
    if (!inView) return undefined;
    if (reduce) {
      setDisplay(value);
      return undefined;
    }
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / (duration * 1000), 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(eased * value));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduce, value, duration]);

  return (
    <span ref={ref} className="metric-number">
      {display}
      {suffix}
    </span>
  );
}

function SectionHeader({ eyebrow, title, center = false }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-80px" }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.08 } } }}
      className={center ? "text-center" : ""}
    >
      <motion.div variants={fadeUp(reduce)} className={`flex items-center gap-3 ${center ? "justify-center" : ""}`}>
        <span className="h-px w-8 bg-accent/50" aria-hidden="true" />
        <span className="font-mono uppercase tracking-[0.25em] text-[11px] text-accent/80">{eyebrow}</span>
        {center && <span className="h-px w-8 bg-accent/50" aria-hidden="true" />}
      </motion.div>
      <motion.h2
        variants={fadeUp(reduce)}
        className={`font-display-italic tracking-tight text-[clamp(1.9rem,3.6vw,2.75rem)] leading-[1.12] mt-4 ${center ? "mx-auto" : ""} max-w-2xl`}
      >
        {title}
      </motion.h2>
    </motion.div>
  );
}

export default function Landing() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);

  const primaryCta =
    "group relative min-h-12 inline-flex items-center justify-center gap-2 rounded-full bg-accent text-[#050505] font-mono uppercase tracking-[0.15em] text-[11px] px-7 py-3 transition-all duration-300 ease-expo hover:bg-white hover:shadow-[0_8px_32px_-8px_rgba(230,192,117,0.6)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-[#050508] motion-reduce:transition-none motion-reduce:hover:translate-y-0";

  return (
    <div className="forensic-field relative min-h-screen bg-background overflow-x-hidden">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:top-4 focus:left-4 rounded-full bg-accent px-5 py-3 text-[#050505] font-mono text-xs uppercase tracking-wider">
        Skip to main content
      </a>
      <LandingNav />

      <main id="main-content">
        <section className="relative min-h-screen flex items-center pt-28 pb-20 border-b border-accent/10">
          <div className="absolute inset-0 z-0" aria-hidden="true">
            <div className="absolute inset-0 opacity-70">
              <Dither
                waveColor={[0.902, 0.753, 0.459]}
                waveSpeed={0.12}
                waveFrequency={3}
                waveAmplitude={0.3}
                colorNum={4}
                pixelSize={2}
                mouseRadius={0.7}
                enableMouseInteraction
              />
            </div>
            <div className="absolute inset-0" style={{ background: "radial-gradient(900px circle at 72% 32%, rgba(230,192,117,0.12), transparent 60%)" }} />
            <div className="absolute inset-0" style={{ background: "rgba(5,5,8,0.28)" }} />
            <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(5,5,8,0.72) 0%, rgba(5,5,8,0.30) 48%, transparent 82%)" }} />
            <div className="absolute inset-x-0 bottom-0 h-72" style={{ background: "linear-gradient(180deg, transparent, #050508)" }} />
          </div>

          <div className="relative z-10 mx-auto max-w-7xl px-6 sm:px-8 hero-editorial-grid w-full">
            <motion.div
              initial="hidden"
              animate="show"
              className="relative"
              variants={{ hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.1, delayChildren: reduce ? 0 : 0.05 } } }}
            >
              <span className="absolute -left-8 top-0 hidden xl:block vertical-classification" aria-hidden="true">
                Examination integrity / restricted workflow
              </span>
              <motion.div variants={fadeUp(reduce)} className="mb-8 flex items-end justify-between gap-6 border-b border-accent/20 pb-3">
                <span className="editorial-index text-4xl sm:text-5xl">01</span>
                <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-muted-foreground">
                  Protocol release / 2026.07
                </span>
              </motion.div>
              <motion.div variants={fadeUp(reduce)} className="flex items-center gap-3">
                <span className="grid place-items-center h-6 w-6 border border-accent/30 bg-accent/10">
                  <Sparkles className="h-3 w-3 text-accent" />
                </span>
                <span className="font-mono uppercase tracking-[0.25em] text-[11px] text-accent">CBSE OSM / Integrity Infrastructure</span>
              </motion.div>

              <h1 className="mt-6 font-display tracking-[-0.045em] text-[clamp(3.65rem,7.6vw,6.3rem)] leading-[0.88]">
                <span className="block overflow-hidden pb-[0.12em] -mb-[0.12em]">
                  <motion.span className="block" variants={lineReveal(reduce)}>Evidence</motion.span>
                </span>
                <span className="block overflow-hidden pb-[0.14em] -mb-[0.14em]">
                  <motion.span className="block font-display-italic text-accent" variants={lineReveal(reduce)}>before marks.</motion.span>
                </span>
              </h1>

              <motion.h2 variants={fadeUp(reduce)} className="font-display tracking-tight text-xl sm:text-2xl text-foreground/90 mt-8 max-w-xl">
                Two independent machine reads. One accountable evaluator.
              </motion.h2>

              <motion.p variants={fadeUp(reduce)} className="font-sans text-base text-muted-foreground/90 mt-5 max-w-lg leading-relaxed">
                Drishti turns every scanned page, rubric citation, disagreement and correction into one defensible chain—without allowing AI to upload a mark.
              </motion.p>

              <motion.div variants={fadeUp(reduce)} className="mt-9 flex flex-col sm:flex-row gap-3 sm:items-center">
                <button onClick={() => navigate("/login")} data-testid="hero-open-console" className={primaryCta}>
                  Open Console
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
                </button>
                <div className="min-h-12 flex items-center gap-2 rounded-full glass px-2 py-2 transition-colors duration-300 focus-within:border-accent/40">
                  <label htmlFor="waitlist-email" className="sr-only">Work email</label>
                  <input
                    id="waitlist-email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@school.edu"
                    data-testid="waitlist-email"
                    className="bg-transparent outline-none font-sans text-sm px-3 w-40 placeholder:text-muted-foreground/60"
                  />
                  <button
                    onClick={() => email && setJoined(true)}
                    data-testid="waitlist-join"
                    className="min-h-9 rounded-full bg-white/5 hover:bg-white/10 active:scale-[0.97] transition-all duration-200 font-mono uppercase tracking-[0.15em] text-[10px] px-4 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {joined ? (
                      <span className="inline-flex items-center gap-1.5 text-verified"><Check className="h-3 w-3" /> Added</span>
                    ) : (
                      "Join Waitlist"
                    )}
                  </button>
                </div>
              </motion.div>

              <motion.div variants={fadeUp(reduce)} className="hero-proof-line mt-10">
                {HERO_METRICS.map((metric) => (
                  <div key={metric.label}>
                    <div className="font-mono text-2xl text-foreground">
                      <CountUp value={metric.value} suffix={metric.suffix} />
                    </div>
                    <div className="font-mono uppercase tracking-[0.18em] text-[9px] text-muted-foreground mt-1.5">{metric.label}</div>
                  </div>
                ))}
              </motion.div>
            </motion.div>

            <motion.div
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="hero-scanner-stage"
              transition={{ duration: reduce ? 0 : 0.9, ease: EASE, delay: reduce ? 0 : 0.2 }}
            >
              <HeroScanner />
            </motion.div>
          </div>

          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-10 hidden sm:flex flex-col items-center gap-3" aria-hidden="true">
            <span className="font-mono uppercase tracking-[0.3em] text-[9px] text-muted-foreground/70">Scroll</span>
            <div className="relative h-10 w-px overflow-hidden bg-gradient-to-b from-accent/40 to-transparent">
              {!reduce && (
                <motion.span
                  className="absolute top-0 left-0 h-3 w-px bg-accent"
                  animate={{ y: [0, 40], opacity: [1, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeIn" }}
                />
              )}
            </div>
          </div>
        </section>

        <div className="forensic-ticker" aria-label="Drishti integrity principles">
          <div className="forensic-ticker__track">
            {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, index) => (
              <span key={`${item}-${index}`}>{item}</span>
            ))}
          </div>
        </div>

        <section className="deferred-section mx-auto max-w-7xl px-6 sm:px-8 pt-20" aria-labelledby="protocol-heading">
          <div className="protocol-ribbon">
            <div>
              <div className="font-mono text-[9px] uppercase tracking-[0.22em] opacity-60">Collision protocol</div>
              <h2 id="protocol-heading" className="mt-3 font-display text-3xl leading-[.95] not-italic">
                Two reads.<br />One human decision.
              </h2>
            </div>
            {PROTOCOL.map(([number, title, copy]) => (
              <div key={number} className="group relative overflow-hidden">
                <span className="editorial-index text-2xl">{number}</span>
                <h3 className="mt-5 font-display text-xl">{title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{copy}</p>
                <ArrowRight className="absolute bottom-4 right-4 h-3.5 w-3.5 text-accent/45 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
              </div>
            ))}
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-6 sm:px-8 pt-20"><ScanBeam /></div>

        <section id="features" className="deferred-section mx-auto max-w-7xl px-6 sm:px-8 py-24 sm:py-32">
          <div className="grid lg:grid-cols-[.72fr_1.28fr] gap-8 lg:gap-16 items-end">
            <div className="editorial-index text-7xl sm:text-8xl leading-none" aria-hidden="true">02—07</div>
            <SectionHeader eyebrow="Six accuracy safeguards" title="Six controls. One unbroken evidence chain." />
          </div>
          <motion.div
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, margin: "-60px" }}
            variants={{ hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.06 } } }}
            className="safeguard-grid mt-14"
          >
            {FEATURES.map((feature, index) => (
              <motion.div key={feature.title} variants={fadeUp(reduce)} className="h-full">
                <SpotlightCard className="safeguard-tile" data-testid={`feature-${feature.title.toLowerCase().replace(/\s/g, "-")}`}>
                  <div className="flex h-full flex-col">
                    <div className="flex items-start justify-between gap-5">
                      <div>
                        <div className="editorial-rule">{feature.tag}</div>
                        <div className="mt-4 font-mono text-[9px] uppercase tracking-[0.18em] text-verified">{feature.signal}</div>
                      </div>
                      <div className="grid place-items-center h-11 w-11 border border-accent/25 bg-accent/[0.06] transition-colors duration-300 group-hover:bg-accent/15 group-hover:border-accent/40">
                        <feature.icon className="h-5 w-5 text-accent" />
                      </div>
                    </div>
                    <div className="mt-auto pt-12">
                      <h3 className="font-display text-[clamp(1.8rem,3vw,2.7rem)] leading-[.96] tracking-tight">{feature.title}</h3>
                      <p className="font-sans text-sm text-muted-foreground mt-4 max-w-xl leading-relaxed">{feature.text}</p>
                    </div>
                    <span className="safeguard-ghost-number" aria-hidden="true">0{index + 1}</span>
                  </div>
                </SpotlightCard>
              </motion.div>
            ))}
          </motion.div>
        </section>

        <section id="how" className="deferred-section mx-auto max-w-7xl px-6 sm:px-8 py-24 sm:py-32">
          <div className="mb-14 grid lg:grid-cols-[1fr_auto] gap-8 items-end">
            <SectionHeader eyebrow="Evidence pipeline" title="From scanned page to a result that can survive scrutiny." />
            <div className="hidden lg:block text-right">
              <div className="editorial-index text-7xl">08</div>
              <div className="font-mono text-[9px] uppercase tracking-[.22em] text-muted-foreground">Scan → appeal</div>
            </div>
          </div>
          <div className="forensic-frame blueprint-panel p-3 sm:p-5">
            <PipelineStrip />
          </div>
        </section>

        <section className="deferred-section relative px-6 sm:px-8 pb-28 sm:pb-36">
          <div className="absolute inset-0" aria-hidden="true" style={{ background: "radial-gradient(640px circle at 50% 50%, rgba(230,192,117,0.09), transparent 70%)" }} />
          <motion.div
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, margin: "-80px" }}
            variants={{ hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.1 } } }}
            className="forensic-frame halftone-panel relative mx-auto max-w-7xl overflow-hidden px-6 py-20 text-center sm:px-12 sm:py-28"
          >
            <span className="absolute -left-3 -top-10 font-display text-[13rem] leading-none text-accent/[0.035]" aria-hidden="true">09</span>
            <motion.div variants={fadeUp(reduce)} className="flex items-center justify-center gap-3">
              <span className="h-px w-8 bg-accent/50" aria-hidden="true" />
              <span className="font-mono uppercase tracking-[0.25em] text-[11px] text-accent/80">Enter the evidence room</span>
              <span className="h-px w-8 bg-accent/50" aria-hidden="true" />
            </motion.div>
            <motion.h2 variants={fadeUp(reduce)} className="font-display tracking-[-0.035em] text-[clamp(2.8rem,7vw,5.8rem)] leading-[.91] mt-6 max-w-4xl mx-auto not-italic">
              Make every mark<br /><span className="font-display-italic text-accent">answerable.</span>
            </motion.h2>
            <motion.p variants={fadeUp(reduce)} className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Seven minutes from raw scan to evaluator-authorized result, with every disagreement visible and every decision sealed.
            </motion.p>
            <motion.div variants={fadeUp(reduce)} className="mt-9">
              <button onClick={() => navigate("/login")} data-testid="cta-launch" className={primaryCta}>
                Launch Drishti Console
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
              </button>
            </motion.div>
          </motion.div>
        </section>
      </main>

      <div className="mx-auto max-w-7xl px-6 sm:px-8"><div className="hairline" /></div>
      <footer className="mx-auto max-w-7xl px-6 sm:px-8 py-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <span className="font-display text-xl tracking-tight">
          <span className="text-foreground">Drish</span><span className="font-display-italic text-accent">ti</span>
        </span>
        <p className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">
          Drishti OSM · Forensic verification and defensible evaluation
        </p>
      </footer>

      <FilmGrain />
    </div>
  );
}
