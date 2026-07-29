import * as React from "react"

/* Dependency-free (no cva / tailwind-merge — not installed).
   API identical: <Badge variant /> + badgeVariants(). */

const cn = (...inputs) => inputs.flat(Infinity).filter(Boolean).join(" ")

const BASE =
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono uppercase tracking-[0.18em] text-[10px] leading-none shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"

const VARIANTS = {
  default: "border-accent/25 bg-accent/10 text-accent",
  secondary: "border-white/10 bg-white/[0.04] text-muted-foreground",
  destructive: "border-rejected/25 bg-rejected/10 text-rejected",
  outline: "border-white/15 text-foreground",
}

function badgeVariants({ variant = "default", className } = {}) {
  return cn(BASE, VARIANTS[variant] || VARIANTS.default, className)
}

function Badge({
  className,
  variant,
  ...props
}) {
  return (<div className={badgeVariants({ variant, className })} {...props} />);
}

export { Badge, badgeVariants }
