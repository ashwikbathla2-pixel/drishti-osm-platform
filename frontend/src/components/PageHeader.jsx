export function PageHeader({ stage, title, description, right }) {
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between" data-testid="page-header">
      <div className="min-w-0 space-y-3">
        {stage && (
          <div className="flex items-center gap-2.5 font-mono uppercase tracking-[0.25em] text-[10px] text-accent/80">
            <span className="relative inline-flex h-[6px] w-[6px]">
              <span className="absolute inset-0 rounded-full bg-accent animate-pulse-dot" />
              <span className="absolute -inset-1 rounded-full bg-accent/20 blur-[2px]" aria-hidden="true" />
            </span>
            {stage}
          </div>
        )}
        <h1 className="font-display text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.04] tracking-[-0.02em] text-foreground">
          {title}
        </h1>
        {description && (
          <p className="font-sans text-sm text-muted-foreground max-w-2xl leading-relaxed">{description}</p>
        )}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

export default PageHeader;
