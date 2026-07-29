import * as React from "react"

const cn = (...inputs) => inputs.flat(Infinity).filter(Boolean).join(" ")

const Textarea = React.forwardRef(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[80px] w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 font-sans text-base leading-relaxed text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition-all duration-200 ease-expo placeholder:text-muted-foreground/70 hover:border-white/20 focus-visible:outline-none focus-visible:border-accent/50 focus-visible:ring-2 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className
      )}
      ref={ref}
      {...props} />
  );
})
Textarea.displayName = "Textarea"

export { Textarea }
