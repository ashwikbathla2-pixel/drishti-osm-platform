import { motion, useReducedMotion } from "framer-motion";
import { FileText, Brain, ShieldCheck } from "lucide-react";

const EASE = [0.16, 1, 0.3, 1];

const STEPS = [
  { icon: FileText, label: "Capture", text: "Every page is checked for order, duplication, sharpness and completeness." },
  { icon: Brain, label: "Independent evaluation", text: "Human and machine reads remain independent until marks are committed." },
  { icon: ShieldCheck, label: "Defensible result", text: "Deviations are moderated and every decision is recorded against evidence." },
];

export function PipelineStrip() {
  const reduce = useReducedMotion();

  const card = {
    hidden: reduce ? { opacity: 0 } : { opacity: 0, y: 26 },
    show: { opacity: 1, y: 0, transition: { duration: reduce ? 0 : 0.7, ease: EASE } },
  };
  const connector = {
    hidden: reduce ? { opacity: 0 } : { opacity: 0, scaleX: 0 },
    show: { opacity: 1, scaleX: 1, transition: { duration: reduce ? 0 : 0.5, ease: EASE, delay: reduce ? 0 : 0.3 } },
  };

  return (
    <motion.div
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-60px" }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.12 } } }}
      className="grid gap-4 md:grid-cols-3"
      data-testid="pipeline-strip"
    >
      {STEPS.map((step, index) => (
        <motion.div
          key={step.label}
          variants={card}
          whileHover={reduce ? undefined : { y: -4 }}
          transition={{ duration: 0.25, ease: EASE }}
          className="group relative rounded-2xl glass p-6 shadow-[inset_0_1px_0_rgba(230,192,117,0.07)] transition-[border-color,box-shadow] duration-300 ease-expo hover:border-accent/25 hover:shadow-[inset_0_1px_0_rgba(230,192,117,0.12),0_16px_40px_-16px_rgba(230,192,117,0.2)] motion-reduce:transition-none"
        >
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] tracking-[0.25em] text-accent/80 metric-number">0{index + 1}</span>
            <span className="hairline flex-1" aria-hidden="true" />
            <span className="font-mono uppercase tracking-[0.2em] text-[9px] text-muted-foreground/60">Step</span>
          </div>
          <div className="mt-5 grid place-items-center h-11 w-11 rounded-xl bg-accent/10 border border-accent/25 transition-colors duration-300 group-hover:bg-accent/15 group-hover:border-accent/40">
            <step.icon className="h-5 w-5 text-accent" />
          </div>
          <h3 className="mt-4 font-display text-2xl tracking-tight">{step.label}</h3>
          <p className="mt-2 font-sans text-sm text-muted-foreground leading-relaxed">{step.text}</p>
          {index < STEPS.length - 1 && (
            <motion.div
              variants={connector}
              className="hidden md:block absolute top-1/2 -right-4 h-px w-4 origin-left bg-gradient-to-r from-accent/50 to-accent/10"
              aria-hidden="true"
            />
          )}
        </motion.div>
      ))}
    </motion.div>
  );
}

export default PipelineStrip;
