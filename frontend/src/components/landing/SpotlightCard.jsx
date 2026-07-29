import { useEffect, useRef } from "react";

/* Spotlight card — the cursor position is written straight to CSS custom
 * properties inside a rAF (no React re-render per mousemove), driving both
 * a soft champagne fill and a 1px border glow that follows the pointer. */
export function SpotlightCard({ children, className = "", ...rest }) {
  const ref = useRef(null);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      el.style.setProperty("--spot-x", `${x}px`);
      el.style.setProperty("--spot-y", `${y}px`);
    });
  };

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      className={`group relative overflow-hidden rounded-2xl glass p-6 shadow-[inset_0_1px_0_rgba(230,192,117,0.06)] transition-all duration-300 ease-expo hover:-translate-y-1 hover:border-white/[0.14] hover:shadow-[inset_0_1px_0_rgba(230,192,117,0.1),0_18px_44px_-18px_rgba(230,192,117,0.22)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${className}`}
      {...rest}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{ background: "radial-gradient(340px circle at var(--spot-x, -200px) var(--spot-y, -200px), rgba(230,192,117,0.10), transparent 70%)" }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{
          padding: "1px",
          background: "radial-gradient(220px circle at var(--spot-x, -200px) var(--spot-y, -200px), rgba(230,192,117,0.5), transparent 70%)",
          WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
        aria-hidden="true"
      />
      <div className="relative">{children}</div>
    </div>
  );
}

export default SpotlightCard;
