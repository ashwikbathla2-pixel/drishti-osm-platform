const MAP = {
  verified: "text-verified border-verified/25 bg-verified/10",
  ok: "text-verified border-verified/25 bg-verified/10",
  ready: "text-verified border-verified/25 bg-verified/10",
  finalized: "text-verified border-verified/25 bg-verified/10",
  upheld: "text-verified border-verified/25 bg-verified/10",
  rejected: "text-rejected border-rejected/25 bg-rejected/10",
  blurry: "text-rejected border-rejected/25 bg-rejected/10",
  reevaluate: "text-rejected border-rejected/25 bg-rejected/10",
  flagged: "text-flagged border-flagged/25 bg-flagged/10",
  in_review: "text-flagged border-flagged/25 bg-flagged/10",
  processing: "text-flagged border-flagged/25 bg-flagged/10",
  neutral: "text-muted-foreground border-white/10 bg-white/[0.03]",
};

/* statuses that are "in flight" get a softly pulsing dot */
const LIVE = new Set(["processing", "in_review"]);

export function StatusPill({ status, label, className = "", ...rest }) {
  const key = (status || "neutral").toString().toLowerCase();
  const cls = MAP[key] || MAP.neutral;
  const live = LIVE.has(key);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap font-mono uppercase tracking-[0.2em] text-[10px] leading-none px-2.5 py-[5px] rounded-full border shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors duration-200 ${cls} ${className}`}
      {...rest}
    >
      <span
        className={`h-[5px] w-[5px] shrink-0 rounded-full bg-current shadow-[0_0_6px_currentColor] ${live ? "animate-pulse-dot" : ""}`}
        aria-hidden="true"
      />
      {label || status}
    </span>
  );
}

export default StatusPill;
