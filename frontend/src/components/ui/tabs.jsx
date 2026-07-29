import * as React from "react"

/* Dependency-free replacement for @radix-ui/react-tabs (not installed).
   Same composition API: <Tabs value/defaultValue/onValueChange>
   <TabsList><TabsTrigger value /></TabsList><TabsContent value /></Tabs> */

const cn = (...inputs) => inputs.flat(Infinity).filter(Boolean).join(" ")

const TabsContext = React.createContext(null)

const Tabs = React.forwardRef(({ className, value, defaultValue, onValueChange, children, ...props }, ref) => {
  const [internal, setInternal] = React.useState(defaultValue)
  const current = value !== undefined ? value : internal
  const baseId = React.useId()
  const setValue = React.useCallback((next) => {
    setInternal(next)
    if (onValueChange) onValueChange(next)
  }, [onValueChange])
  const ctx = React.useMemo(() => ({ current, setValue, baseId }), [current, setValue, baseId])
  return (
    <div ref={ref} className={className} {...props}>
      <TabsContext.Provider value={ctx}>{children}</TabsContext.Provider>
    </div>
  )
})
Tabs.displayName = "Tabs"

function handleListKeys(event) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return
  const tabs = Array.from(event.currentTarget.querySelectorAll('[role="tab"]:not([disabled])'))
  const index = tabs.indexOf(document.activeElement)
  if (index === -1 || tabs.length === 0) return
  event.preventDefault()
  let next = index
  if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length
  if (event.key === "ArrowRight") next = (index + 1) % tabs.length
  if (event.key === "Home") next = 0
  if (event.key === "End") next = tabs.length - 1
  tabs[next].focus()
  tabs[next].click()
}

const TabsList = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    role="tablist"
    onKeyDown={handleListKeys}
    className={cn(
      "inline-flex h-10 items-center justify-center gap-1 rounded-full border border-white/[0.06] bg-white/[0.02] p-1 text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]",
      className
    )}
    {...props} />
))
TabsList.displayName = "TabsList"

const TabsTrigger = React.forwardRef(({ className, value, onClick, ...props }, ref) => {
  const ctx = React.useContext(TabsContext)
  const active = ctx && ctx.current === value
  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={ctx ? `${ctx.baseId}-content-${value}` : undefined}
      id={ctx ? `${ctx.baseId}-trigger-${value}` : undefined}
      tabIndex={active || !(ctx && ctx.current) ? 0 : -1}
      data-state={active ? "active" : "inactive"}
      onClick={(event) => {
        if (onClick) onClick(event)
        if (ctx) ctx.setValue(value)
      }}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent px-4 py-1.5 font-mono uppercase tracking-[0.14em] text-[11px] leading-none transition-all duration-200 ease-expo hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[state=active]:border-accent/25 data-[state=active]:bg-accent/10 data-[state=active]:text-accent data-[state=active]:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]",
        className
      )}
      {...props} />
  )
})
TabsTrigger.displayName = "TabsTrigger"

const TabsContent = React.forwardRef(({ className, value, ...props }, ref) => {
  const ctx = React.useContext(TabsContext)
  const active = ctx && ctx.current === value
  if (!active) return null
  return (
    <div
      ref={ref}
      role="tabpanel"
      id={ctx ? `${ctx.baseId}-content-${value}` : undefined}
      aria-labelledby={ctx ? `${ctx.baseId}-trigger-${value}` : undefined}
      tabIndex={0}
      data-state="active"
      className={cn("mt-3 animate-fade-up focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      {...props} />
  )
})
TabsContent.displayName = "TabsContent"

export { Tabs, TabsList, TabsTrigger, TabsContent }
