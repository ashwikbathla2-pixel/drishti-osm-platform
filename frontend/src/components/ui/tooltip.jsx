import * as React from "react"
import { createPortal } from "react-dom"

/* Dependency-free replacement for @radix-ui/react-tooltip (not installed).
   Same composition API: <TooltipProvider><Tooltip><TooltipTrigger asChild />
   <TooltipContent side sideOffset /></Tooltip></TooltipProvider> */

const cn = (...inputs) => inputs.flat(Infinity).filter(Boolean).join(" ")

const TooltipContext = React.createContext(null)

function TooltipProvider({ children }) {
  return <>{children}</>
}

function Tooltip({ children, open: openProp, onOpenChange, delayDuration = 150 }) {
  const [internal, setInternal] = React.useState(false)
  const isOpen = openProp !== undefined ? openProp : internal
  const timerRef = React.useRef(null)
  const triggerRef = React.useRef(null)
  const setOpen = React.useCallback((next) => {
    setInternal(next)
    if (onOpenChange) onOpenChange(next)
  }, [onOpenChange])
  const show = React.useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setOpen(true), delayDuration)
  }, [delayDuration, setOpen])
  const hide = React.useCallback(() => {
    clearTimeout(timerRef.current)
    setOpen(false)
  }, [setOpen])
  React.useEffect(() => () => clearTimeout(timerRef.current), [])
  const ctx = React.useMemo(() => ({ open: isOpen, show, hide, triggerRef }), [isOpen, show, hide])
  return <TooltipContext.Provider value={ctx}>{children}</TooltipContext.Provider>
}

const composeHandlers = (theirs, ours) => (event) => {
  if (theirs) theirs(event)
  ours(event)
}

const TooltipTrigger = React.forwardRef(({ asChild, children, ...props }, ref) => {
  const ctx = React.useContext(TooltipContext)
  const setRefs = (node) => {
    if (ctx) ctx.triggerRef.current = node
    if (typeof ref === "function") ref(node)
    else if (ref) ref.current = node
  }
  const handlers = ctx ? {
    onMouseEnter: composeHandlers(props.onMouseEnter, ctx.show),
    onMouseLeave: composeHandlers(props.onMouseLeave, ctx.hide),
    onFocus: composeHandlers(props.onFocus, ctx.show),
    onBlur: composeHandlers(props.onBlur, ctx.hide),
  } : {}
  if (asChild && React.isValidElement(children)) {
    const childHandlers = ctx ? {
      onMouseEnter: composeHandlers(children.props.onMouseEnter, ctx.show),
      onMouseLeave: composeHandlers(children.props.onMouseLeave, ctx.hide),
      onFocus: composeHandlers(children.props.onFocus, ctx.show),
      onBlur: composeHandlers(children.props.onBlur, ctx.hide),
    } : {}
    return React.cloneElement(children, { ...props, ...childHandlers, ref: setRefs })
  }
  return (
    <button type="button" ref={setRefs} {...props} {...handlers}>
      {children}
    </button>
  )
})
TooltipTrigger.displayName = "TooltipTrigger"

const TooltipContent = React.forwardRef(({ className, side = "top", sideOffset = 4, ...props }, ref) => {
  const ctx = React.useContext(TooltipContext)
  if (!ctx || !ctx.open || typeof document === "undefined") return null
  const trigger = ctx.triggerRef.current
  if (!trigger) return null
  const rect = trigger.getBoundingClientRect()
  let style
  if (side === "bottom") {
    style = { top: rect.bottom + sideOffset, left: rect.left + rect.width / 2, transform: "translate(-50%, 0)" }
  } else if (side === "left") {
    style = { top: rect.top + rect.height / 2, left: rect.left - sideOffset, transform: "translate(-100%, -50%)" }
  } else if (side === "right") {
    style = { top: rect.top + rect.height / 2, left: rect.right + sideOffset, transform: "translate(0, -50%)" }
  } else {
    style = { top: rect.top - sideOffset, left: rect.left + rect.width / 2, transform: "translate(-50%, -100%)" }
  }
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      style={{ position: "fixed", ...style }}
      className={cn(
        "z-[60] pointer-events-none max-w-xs rounded-lg glass-elevated px-3 py-1.5 font-mono text-[11px] leading-relaxed text-foreground animate-in fade-in-0 zoom-in-95 duration-150",
        className
      )}
      {...props} />,
    document.body
  )
})
TooltipContent.displayName = "TooltipContent"

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
