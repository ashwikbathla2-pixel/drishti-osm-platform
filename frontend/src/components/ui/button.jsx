import * as React from "react"

/* Dependency-free: no radix Slot / cva / tailwind-merge (not installed).
   Exported API is identical: <Button variant size asChild /> + buttonVariants(). */

const cn = (...inputs) => inputs.flat(Infinity).filter(Boolean).join(" ")

const Slot = React.forwardRef(({ children, className, ...props }, ref) => {
  if (!React.isValidElement(children)) return null
  return React.cloneElement(children, {
    ...props,
    ref,
    className: cn(className, children.props.className),
  })
})
Slot.displayName = "Slot"

const BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-sans text-sm font-medium transition-all duration-200 ease-expo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"

const VARIANTS = {
  default:
    "bg-accent text-accent-foreground shadow-elev-1 hover:bg-[#f0d191] hover:shadow-glow-gold",
  destructive:
    "border border-rejected/25 bg-rejected/10 text-rejected hover:border-rejected/40 hover:bg-rejected/15",
  outline:
    "border border-white/10 bg-white/[0.03] text-foreground hover:border-accent/40 hover:bg-white/[0.06]",
  secondary:
    "border border-white/10 bg-white/[0.05] text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/20 hover:bg-white/[0.08]",
  ghost: "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground",
  link: "text-accent underline-offset-4 hover:underline",
}

const SIZES = {
  default: "h-9 px-5 py-2",
  sm: "h-8 px-3.5 text-xs",
  lg: "h-11 px-8",
  icon: "h-9 w-9",
}

function buttonVariants({ variant = "default", size = "default", className } = {}) {
  return cn(BASE, VARIANTS[variant] || VARIANTS.default, SIZES[size] || SIZES.default, className)
}

const Button = React.forwardRef(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button"
  return (
    <Comp
      className={buttonVariants({ variant, size, className })}
      ref={ref}
      {...props} />
  );
})
Button.displayName = "Button"

export { Button, buttonVariants }
