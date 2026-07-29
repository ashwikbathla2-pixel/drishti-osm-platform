import * as React from "react"
import { createPortal } from "react-dom"
import { X } from "lucide-react"

/* Dependency-free replacement for @radix-ui/react-dialog (not installed).
   Same composition API: <Dialog open/onOpenChange><DialogTrigger asChild />
   <DialogContent>…</DialogContent></Dialog> */

const cn = (...inputs) => inputs.flat(Infinity).filter(Boolean).join(" ")

const DialogContext = React.createContext(null)

function Dialog({ open, defaultOpen = false, onOpenChange, children }) {
  const [internal, setInternal] = React.useState(defaultOpen)
  const isOpen = open !== undefined ? open : internal
  const setOpen = React.useCallback((next) => {
    setInternal(next)
    if (onOpenChange) onOpenChange(next)
  }, [onOpenChange])
  const ctx = React.useMemo(() => ({ open: isOpen, setOpen }), [isOpen, setOpen])
  return <DialogContext.Provider value={ctx}>{children}</DialogContext.Provider>
}

const DialogTrigger = React.forwardRef(({ asChild, children, onClick, ...props }, ref) => {
  const ctx = React.useContext(DialogContext)
  const open = (event) => {
    if (onClick) onClick(event)
    if (ctx) ctx.setOpen(true)
  }
  if (asChild && React.isValidElement(children)) {
    return React.cloneElement(children, {
      ...props,
      ref,
      onClick: (event) => {
        if (children.props.onClick) children.props.onClick(event)
        open(event)
      },
    })
  }
  return <button type="button" ref={ref} onClick={open} {...props}>{children}</button>
})
DialogTrigger.displayName = "DialogTrigger"

const DialogClose = React.forwardRef(({ asChild, children, onClick, className, ...props }, ref) => {
  const ctx = React.useContext(DialogContext)
  const close = (event) => {
    if (onClick) onClick(event)
    if (ctx) ctx.setOpen(false)
  }
  if (asChild && React.isValidElement(children)) {
    return React.cloneElement(children, {
      ...props,
      ref,
      onClick: (event) => {
        if (children.props.onClick) children.props.onClick(event)
        close(event)
      },
    })
  }
  return <button type="button" ref={ref} onClick={close} className={className} {...props}>{children}</button>
})
DialogClose.displayName = "DialogClose"

function DialogPortal({ children }) {
  if (typeof document === "undefined") return null
  return createPortal(children, document.body)
}

const DialogOverlay = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    data-state="open"
    className={cn(
      "fixed inset-0 z-50 bg-black/70 backdrop-blur-sm animate-in fade-in-0 duration-200",
      className
    )}
    {...props} />
))
DialogOverlay.displayName = "DialogOverlay"

const DialogContent = React.forwardRef(({ className, children, ...props }, ref) => {
  const ctx = React.useContext(DialogContext)
  const isOpen = ctx ? ctx.open : false
  const setOpen = ctx ? ctx.setOpen : undefined
  const innerRef = React.useRef(null)

  React.useEffect(() => {
    if (!isOpen) return undefined
    const onKey = (event) => {
      if (event.key === "Escape" && setOpen) setOpen(false)
    }
    document.addEventListener("keydown", onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const frame = requestAnimationFrame(() => {
      if (innerRef.current) innerRef.current.focus({ preventScroll: true })
    })
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = previousOverflow
      cancelAnimationFrame(frame)
    }
  }, [isOpen, setOpen])

  if (!isOpen) return null
  return (
    <DialogPortal>
      <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4 sm:p-6">
        <DialogOverlay onClick={() => setOpen && setOpen(false)} className="absolute inset-0" />
        <div
          ref={(node) => {
            innerRef.current = node
            if (typeof ref === "function") ref(node)
            else if (ref) ref.current = node
          }}
          role="dialog"
          aria-modal="true"
          tabIndex={-1}
          data-state="open"
          className={cn(
            "relative z-10 grid w-full max-w-lg gap-4 rounded-2xl glass-elevated p-6 outline-none duration-200 animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2",
            className
          )}
          {...props}>
          {children}
          <button
            type="button"
            onClick={() => setOpen && setOpen(false)}
            aria-label="Close dialog"
            className="pressable absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg border border-transparent text-muted-foreground transition-all duration-200 ease-expo hover:border-white/10 hover:bg-white/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </button>
        </div>
      </div>
    </DialogPortal>
  )
})
DialogContent.displayName = "DialogContent"

const DialogHeader = ({
  className,
  ...props
}) => (
  <div
    className={cn("flex flex-col space-y-1.5 text-center sm:text-left", className)}
    {...props} />
)
DialogHeader.displayName = "DialogHeader"

const DialogFooter = ({
  className,
  ...props
}) => (
  <div
    className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
    {...props} />
)
DialogFooter.displayName = "DialogFooter"

const DialogTitle = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("font-display text-2xl leading-tight tracking-tight", className)}
    {...props} />
))
DialogTitle.displayName = "DialogTitle"

const DialogDescription = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("font-sans text-sm leading-relaxed text-muted-foreground", className)}
    {...props} />
))
DialogDescription.displayName = "DialogDescription"

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
