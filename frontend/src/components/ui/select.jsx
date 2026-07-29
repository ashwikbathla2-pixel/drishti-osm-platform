import * as React from "react"
import { createPortal } from "react-dom"
import { Check, ChevronDown } from "lucide-react"

/* Dependency-free replacement for @radix-ui/react-select (not installed).
   Same composition API: <Select value/onValueChange><SelectTrigger>
   <SelectValue placeholder /></SelectTrigger><SelectContent>
   <SelectItem value>…</SelectItem></SelectContent></Select> */

const cn = (...inputs) => inputs.flat(Infinity).filter(Boolean).join(" ")

const SelectContext = React.createContext(null)

function collectItems(children, out) {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return
    if (child.type === SelectItem) {
      out.push({ value: child.props.value, label: child.props.children })
      return
    }
    if (child.props && child.props.children) collectItems(child.props.children, out)
  })
  return out
}

function Select({ value, defaultValue, onValueChange, open: openProp, defaultOpen = false, onOpenChange, disabled, children }) {
  const [internalValue, setInternalValue] = React.useState(defaultValue)
  const currentValue = value !== undefined ? value : internalValue
  const [internalOpen, setInternalOpen] = React.useState(defaultOpen)
  const isOpen = openProp !== undefined ? openProp : internalOpen
  const triggerRef = React.useRef(null)
  const contentRef = React.useRef(null)

  const setOpen = React.useCallback((next) => {
    setInternalOpen(next)
    if (onOpenChange) onOpenChange(next)
  }, [onOpenChange])

  const setValue = React.useCallback((next) => {
    setInternalValue(next)
    if (onValueChange) onValueChange(next)
    setOpen(false)
    requestAnimationFrame(() => {
      if (triggerRef.current) triggerRef.current.focus({ preventScroll: true })
    })
  }, [onValueChange, setOpen])

  const items = collectItems(children, [])
  const ctx = { value: currentValue, setValue, open: isOpen, setOpen, triggerRef, contentRef, items, disabled }
  return <SelectContext.Provider value={ctx}>{children}</SelectContext.Provider>
}

function SelectGroup({ className, ...props }) {
  return <div role="group" className={className} {...props} />
}

function SelectValue({ placeholder, className }) {
  const ctx = React.useContext(SelectContext)
  const selected = ctx ? ctx.items.find((item) => item.value === ctx.value) : undefined
  if (ctx && ctx.value !== undefined && ctx.value !== null && ctx.value !== "") {
    return <span className={cn("truncate", className)}>{selected ? selected.label : String(ctx.value)}</span>
  }
  return <span className={cn("truncate text-muted-foreground/70", className)}>{placeholder}</span>
}

const SelectTrigger = React.forwardRef(({ className, children, onClick, onKeyDown, ...props }, ref) => {
  const ctx = React.useContext(SelectContext)
  const setRefs = (node) => {
    if (ctx) ctx.triggerRef.current = node
    if (typeof ref === "function") ref(node)
    else if (ref) ref.current = node
  }
  return (
    <button
      type="button"
      ref={setRefs}
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={ctx ? ctx.open : false}
      disabled={ctx ? ctx.disabled : undefined}
      data-state={ctx && ctx.open ? "open" : "closed"}
      data-placeholder={ctx && (ctx.value === undefined || ctx.value === null || ctx.value === "") ? "" : undefined}
      onClick={(event) => {
        if (onClick) onClick(event)
        if (ctx) ctx.setOpen(!ctx.open)
      }}
      onKeyDown={(event) => {
        if (onKeyDown) onKeyDown(event)
        if (!ctx) return
        if (["ArrowDown", "ArrowUp"].includes(event.key)) {
          event.preventDefault()
          ctx.setOpen(true)
        }
      }}
      className={cn(
        "group flex h-10 w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 font-sans text-sm text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition-all duration-200 ease-expo hover:border-white/20 focus-visible:outline-none focus-visible:border-accent/50 focus-visible:ring-2 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-muted-foreground/70 data-[state=open]:border-accent/40 [&>span]:line-clamp-1",
        className
      )}
      {...props}>
      {children}
      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-expo group-data-[state=open]:rotate-180" aria-hidden="true" />
    </button>
  )
})
SelectTrigger.displayName = "SelectTrigger"

/* Kept for API compatibility — the panel scrolls natively. */
const SelectScrollUpButton = React.forwardRef(() => null)
SelectScrollUpButton.displayName = "SelectScrollUpButton"
const SelectScrollDownButton = React.forwardRef(() => null)
SelectScrollDownButton.displayName = "SelectScrollDownButton"

function handleContentKeys(event) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
  const options = Array.from(event.currentTarget.querySelectorAll('[role="option"]:not([disabled])'))
  if (options.length === 0) return
  event.preventDefault()
  const index = options.indexOf(document.activeElement)
  let next = index
  if (event.key === "ArrowDown") next = index < 0 ? 0 : Math.min(index + 1, options.length - 1)
  if (event.key === "ArrowUp") next = index < 0 ? options.length - 1 : Math.max(index - 1, 0)
  if (event.key === "Home") next = 0
  if (event.key === "End") next = options.length - 1
  options[next].focus()
}

const SelectContent = React.forwardRef(({ className, children, position = "popper", ...props }, ref) => {
  const ctx = React.useContext(SelectContext)
  const isOpen = ctx ? ctx.open : false

  React.useEffect(() => {
    if (!ctx || !isOpen) return undefined
    const onPointerDown = (event) => {
      if (ctx.contentRef.current && ctx.contentRef.current.contains(event.target)) return
      if (ctx.triggerRef.current && ctx.triggerRef.current.contains(event.target)) return
      ctx.setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === "Escape" || event.key === "Tab") {
        ctx.setOpen(false)
        if (event.key === "Escape" && ctx.triggerRef.current) ctx.triggerRef.current.focus()
      }
    }
    const onReposition = () => ctx.setOpen(false)
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKey)
    window.addEventListener("resize", onReposition)
    window.addEventListener("scroll", onReposition)
    const frame = requestAnimationFrame(() => {
      const panel = ctx.contentRef.current
      if (!panel) return
      const target = panel.querySelector('[aria-selected="true"]') || panel.querySelector('[role="option"]')
      if (target) target.focus({ preventScroll: true })
    })
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKey)
      window.removeEventListener("resize", onReposition)
      window.removeEventListener("scroll", onReposition)
      cancelAnimationFrame(frame)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  if (!ctx || !isOpen || typeof document === "undefined") return null
  const trigger = ctx.triggerRef.current
  if (!trigger) return null
  const rect = trigger.getBoundingClientRect()
  const viewportHeight = window.innerHeight
  const spaceBelow = viewportHeight - rect.bottom
  const openUp = spaceBelow < 220 && rect.top > spaceBelow
  const maxHeight = Math.max(120, Math.min(320, (openUp ? rect.top : spaceBelow) - 16))
  const style = {
    position: "fixed",
    left: rect.left,
    minWidth: rect.width,
    maxHeight,
    ...(openUp ? { bottom: viewportHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
  }

  return createPortal(
    <div
      ref={(node) => {
        ctx.contentRef.current = node
        if (typeof ref === "function") ref(node)
        else if (ref) ref.current = node
      }}
      role="listbox"
      tabIndex={-1}
      data-state="open"
      style={style}
      onKeyDown={handleContentKeys}
      className={cn(
        "z-50 overflow-y-auto overflow-x-hidden rounded-xl glass-elevated p-1 shadow-elev-3 animate-in fade-in-0 zoom-in-95 duration-150",
        openUp ? "origin-bottom slide-in-from-bottom-1" : "origin-top slide-in-from-top-1",
        className
      )}
      {...props}>
      {children}
    </div>,
    document.body
  )
})
SelectContent.displayName = "SelectContent"

const SelectLabel = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("px-3 py-2 font-mono uppercase tracking-[0.18em] text-[9px] text-muted-foreground", className)}
    {...props} />
))
SelectLabel.displayName = "SelectLabel"

const SelectItem = React.forwardRef(({ className, children, value, disabled, onClick, ...props }, ref) => {
  const ctx = React.useContext(SelectContext)
  const selected = ctx ? ctx.value === value : false
  return (
    <button
      type="button"
      ref={ref}
      role="option"
      aria-selected={selected}
      disabled={disabled}
      data-selected={selected ? "true" : undefined}
      onClick={(event) => {
        if (onClick) onClick(event)
        if (ctx) ctx.setValue(value)
      }}
      className={cn(
        "relative flex w-full cursor-pointer select-none items-center rounded-lg py-2 pl-3 pr-9 text-left font-sans text-sm transition-colors duration-150 outline-none disabled:pointer-events-none disabled:opacity-50",
        selected ? "text-accent" : "text-muted-foreground hover:bg-accent/10 hover:text-foreground focus:bg-accent/10 focus:text-foreground",
        selected && "bg-accent/[0.07] focus:bg-accent/10",
        className
      )}
      {...props}>
      <span className="absolute right-2.5 flex h-3.5 w-3.5 items-center justify-center">
        {selected && <Check className="h-4 w-4" aria-hidden="true" />}
      </span>
      <span className="truncate">{children}</span>
    </button>
  )
})
SelectItem.displayName = "SelectItem"

const SelectSeparator = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    aria-hidden="true"
    className={cn("-mx-1 my-1 h-px bg-white/[0.06]", className)}
    {...props} />
))
SelectSeparator.displayName = "SelectSeparator"

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
}
