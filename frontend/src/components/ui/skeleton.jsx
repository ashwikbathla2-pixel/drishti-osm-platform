const cn = (...inputs) => inputs.flat(Infinity).filter(Boolean).join(" ")

/* Champagne-on-dark shimmer. `.shimmer` (index.css) paints a slow gold
   sweep and falls back to a static block under prefers-reduced-motion. */
function Skeleton({
  className,
  ...props
}) {
  return (
    <div
      aria-hidden="true"
      className={cn("shimmer rounded-md bg-white/[0.04]", className)}
      {...props} />
  );
}

export { Skeleton }
