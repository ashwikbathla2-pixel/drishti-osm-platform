import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Activity,
  BadgeCheck,
  BookOpenCheck,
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

const FEATURES = [
  { icon: ScanSearch, title: "ScriptDNA + AnswerMap", text: "Detects missing, blurred, duplicated or misplaced pages and maps every response to its evidence region." },
  { icon: ShieldCheck, title: "Blind Evidence Twin", text: "Keeps the independent second read hidden until the evaluator commits marks, then cites page and rubric evidence." },
  { icon: Activity, title: "MarkerGuard", text: "Uses calibration seeds, drift signals and targeted back-reading to protect consistency without medical profiling." },
  { icon: Scale, title: "Risk Moderation", text: "Routes the answers that need attention using explainable scan, marking and confidence signals—not one blunt threshold." },
  { icon: BookOpenCheck, title: "Rubric Time Machine", text: "Versions every scheme clarification and reopens only the affected answers for blind human review." },
  { icon: BadgeCheck, title: "Candidate Proof Passport", text: "Connects the final result to its page manifest, rubric version, correction trail and precise re-evaluation request." },
];

function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll(".reveal");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.classList.add("is-visible");
      });
    }, { threshold: 0.12 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

export default function Landing() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);
  useReveal();

  return (
    <div className="relative min-h-screen bg-background overflow-x-hidden">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:top-4 focus:left-4 rounded-full bg-accent px-5 py-3 text-[#050505] font-mono text-xs uppercase tracking-wider">
        Skip to main content
      </a>
      <LandingNav />

      <main id="main-content">
        <section className="relative min-h-screen flex items-center pt-28 pb-20">
          <div className="absolute inset-0 z-0" aria-hidden="true">
            <div className="absolute inset-0 opacity-90">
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

          <div className="relative z-10 mx-auto max-w-6xl px-6 sm:px-8 grid lg:grid-cols-2 gap-14 items-center w-full">
            <motion.div initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.12 } } }}>
              {[
                <div key="eyebrow" className="font-mono uppercase tracking-[0.2em] text-[11px] text-accent flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5" /> CBSE OSM Integrity Platform
                </div>,
                <h1 key="heading" className="font-display text-5xl sm:text-6xl lg:text-[4.5rem] leading-[1.01] mt-5">
                  Every Mark.<br /><span className="font-display-italic text-accent">Defensible.</span>
                </h1>,
                <h2 key="subheading" className="font-display-italic text-xl sm:text-2xl text-muted-foreground mt-5">
                  Independent evaluation with evidence behind every decision.
                </h2>,
                <p key="copy" className="font-sans text-base text-muted-foreground/90 mt-5 max-w-lg leading-relaxed">
                  Drishti connects scan integrity, independent judgement, evaluator consistency, rubric changes and re-evaluation in one evidence chain.
                </p>,
                <div key="actions" className="mt-8 flex flex-col sm:flex-row gap-3 sm:items-center">
                  <button onClick={() => navigate("/login")} data-testid="hero-open-console" className="group min-h-12 inline-flex items-center justify-center gap-2 rounded-full bg-accent text-[#050505] font-mono uppercase tracking-[0.15em] text-[11px] px-6 py-3 hover:bg-white transition-colors duration-300">
                    Open Console <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                  <div className="min-h-12 flex items-center gap-2 rounded-full glass px-2 py-2">
                    <label htmlFor="waitlist-email" className="sr-only">Work email</label>
                    <input id="waitlist-email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@school.edu" data-testid="waitlist-email" className="bg-transparent outline-none font-sans text-sm px-3 w-40 placeholder:text-muted-foreground/60" />
                    <button onClick={() => email && setJoined(true)} data-testid="waitlist-join" className="min-h-9 rounded-full bg-white/5 hover:bg-white/10 transition-colors font-mono uppercase tracking-[0.15em] text-[10px] px-4 py-1.5">
                      {joined ? "Added" : "Join Waitlist"}
                    </button>
                  </div>
                </div>,
              ].map((child, index) => (
                <motion.div key={index} variants={{ hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] } } }}>
                  {child}
                </motion.div>
              ))}
            </motion.div>

            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}>
              <HeroScanner />
            </motion.div>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-6 sm:px-8"><ScanBeam /></div>

        <section id="features" className="mx-auto max-w-6xl px-6 sm:px-8 py-24">
          <div className="reveal">
            <div className="font-mono uppercase tracking-[0.2em] text-[11px] text-accent/80">Six accuracy safeguards</div>
            <h2 className="font-display-italic text-3xl sm:text-4xl mt-3 max-w-2xl">The features an on-screen marking system cannot afford to miss.</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-12">
            {FEATURES.map((feature) => (
              <SpotlightCard key={feature.title} className="reveal" data-testid={`feature-${feature.title.toLowerCase().replace(/\s/g, "-")}`}>
                <div className="grid place-items-center h-11 w-11 rounded-xl bg-accent/10 border border-accent/25">
                  <feature.icon className="h-5 w-5 text-accent" />
                </div>
                <h3 className="font-display text-2xl mt-5">{feature.title}</h3>
                <p className="font-sans text-sm text-muted-foreground mt-2 leading-relaxed">{feature.text}</p>
              </SpotlightCard>
            ))}
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl px-6 sm:px-8 py-24">
          <div className="reveal mb-12">
            <div className="font-mono uppercase tracking-[0.2em] text-[11px] text-accent/80">How it works</div>
            <h2 className="font-display-italic text-3xl sm:text-4xl mt-3 max-w-2xl">From scanned page to a verified, auditable result.</h2>
          </div>
          <div className="reveal"><PipelineStrip /></div>
        </section>

        <section className="relative py-28">
          <div className="absolute inset-0" aria-hidden="true" style={{ background: "radial-gradient(600px circle at 50% 50%, rgba(230,192,117,0.08), transparent 70%)" }} />
          <div className="relative mx-auto max-w-3xl px-6 text-center reveal">
            <h2 className="font-display-italic text-4xl sm:text-5xl">Every page verified. Every mark explained.</h2>
            <button onClick={() => navigate("/login")} data-testid="cta-launch" className="mt-8 min-h-12 inline-flex items-center gap-2 rounded-full bg-accent text-[#050505] font-mono uppercase tracking-[0.15em] text-[11px] px-7 py-3.5 hover:bg-white transition-colors duration-300">
              Launch Drishti Console <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      </main>

      <div className="mx-auto max-w-6xl px-6 sm:px-8"><div className="hairline" /></div>
      <footer className="mx-auto max-w-6xl px-6 sm:px-8 py-10">
        <p className="font-mono uppercase tracking-[0.2em] text-[10px] text-muted-foreground">
          Drishti OSM · Forensic verification and defensible evaluation
        </p>
      </footer>
    </div>
  );
}
