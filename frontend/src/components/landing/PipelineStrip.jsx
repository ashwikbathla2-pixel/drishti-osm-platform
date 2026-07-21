import { FileText, Brain, ShieldCheck } from "lucide-react";

const STEPS = [
  { icon: FileText, label: "Capture", text: "Every page is checked for order, duplication, sharpness and completeness." },
  { icon: Brain, label: "Independent evaluation", text: "Human and machine reads remain independent until marks are committed." },
  { icon: ShieldCheck, label: "Defensible result", text: "Deviations are moderated and every decision is recorded against evidence." },
];

export function PipelineStrip() {
  return (
    <div className="grid gap-4 md:grid-cols-3" data-testid="pipeline-strip">
      {STEPS.map((step, index) => (
        <div key={step.label} className="relative rounded-2xl glass p-6">
          <div className="font-mono uppercase tracking-[0.2em] text-[10px] text-accent/70">Step {index + 1}</div>
          <div className="mt-4 grid place-items-center h-11 w-11 rounded-xl bg-accent/10 border border-accent/25">
            <step.icon className="h-5 w-5 text-accent" />
          </div>
          <h3 className="mt-4 font-display text-2xl">{step.label}</h3>
          <p className="mt-2 font-sans text-sm text-muted-foreground leading-relaxed">{step.text}</p>
          {index < STEPS.length - 1 && <div className="hidden md:block absolute top-1/2 -right-2 h-px w-4 bg-accent/30" />}
        </div>
      ))}
    </div>
  );
}

export default PipelineStrip;
