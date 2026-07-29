import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, ArrowLeft } from "lucide-react";

const toolBtn =
  "pressable grid place-items-center h-7 w-7 rounded-lg border border-white/[0.06] bg-white/[0.03] text-muted-foreground transition-all duration-200 ease-expo hover:border-accent/30 hover:bg-white/[0.06] hover:text-foreground";

export function PageViewer({ title, pageCount, getImageUrl, onBack, onViewedChange }) {
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [viewed, setViewed] = useState(() => new Set([1]));

  useEffect(() => {
    setViewed((prev) => {
      if (prev.has(page)) return prev;
      const next = new Set(prev);
      next.add(page);
      return next;
    });
  }, [page]);

  useEffect(() => {
    onViewedChange && onViewedChange(Array.from(viewed));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewed]);

  const go = (d) => setPage((p) => Math.min(pageCount, Math.max(1, p + d)));

  return (
    <div className="rounded-2xl glass overflow-hidden flex flex-col" data-testid="page-viewer">
      {/* control bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-white/[0.06] bg-white/[0.015]">
        <div className="flex items-center gap-2">
          {onBack && (
            <button onClick={onBack} data-testid="viewer-back"
              className="pressable flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-1.5 font-mono uppercase tracking-[0.15em] text-[10px] text-muted-foreground transition-all duration-200 ease-expo hover:border-accent/30 hover:bg-white/[0.06] hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Queue
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setZoom((z) => Math.max(50, z - 25))} data-testid="viewer-zoom-out"
            aria-label="Zoom out" className={toolBtn}><ZoomOut className="h-3.5 w-3.5" /></button>
          <span className="font-mono text-[11px] metric-number text-muted-foreground w-12 text-center">{zoom}%</span>
          <button onClick={() => setZoom((z) => Math.min(200, z + 25))} data-testid="viewer-zoom-in"
            aria-label="Zoom in" className={toolBtn}><ZoomIn className="h-3.5 w-3.5" /></button>
          <div className="w-px h-5 bg-white/10 mx-1" aria-hidden="true" />
          <button onClick={() => go(-1)} data-testid="viewer-prev" aria-label="Previous page"
            className={toolBtn}><ChevronLeft className="h-3.5 w-3.5" /></button>
          <span className="font-mono text-[11px] metric-number text-muted-foreground whitespace-nowrap px-1">Page {page} of {pageCount}</span>
          <button onClick={() => go(1)} data-testid="viewer-next" aria-label="Next page"
            className={toolBtn}><ChevronRight className="h-3.5 w-3.5" /></button>
        </div>
      </div>

      {/* canvas */}
      <div className="relative bg-black/60 overflow-auto" style={{ height: "560px" }}>
        <div className="min-h-full grid place-items-center p-6">
          <img src={getImageUrl(page)} alt={`${title} page ${page}`}
            style={{ transform: `scale(${zoom / 100})`, transformOrigin: "center top" }}
            className="max-w-full rounded-lg shadow-elev-3 ring-1 ring-white/10 transition-transform duration-200 ease-expo" data-testid="viewer-image" />
        </div>
        <div className="absolute top-3 left-3 rounded-full glass-elevated px-3 py-1.5 font-mono uppercase tracking-[0.2em] text-[9px] text-accent" data-testid="viewer-viewed-count">
          Viewed: {viewed.size} / {pageCount} pages
        </div>
      </div>

      {/* thumbnail rail */}
      <div className="flex gap-2 overflow-x-auto p-3 border-t border-white/[0.06] bg-white/[0.015]">
        {Array.from({ length: pageCount }).map((_, i) => {
          const n = i + 1;
          const active = page === n;
          return (
            <button key={n} onClick={() => setPage(n)} data-testid={`thumb-${n}`}
              aria-label={`Go to page ${n}`} aria-current={active ? "true" : undefined}
              className={`pressable relative shrink-0 h-16 w-12 rounded-md overflow-hidden border transition-all duration-200 ease-expo ${
                active
                  ? "border-accent shadow-[0_0_12px_-2px_rgba(230,192,117,0.5)]"
                  : "border-white/10 opacity-70 hover:opacity-100 hover:border-accent/40 hover:-translate-y-0.5"
              }`}>
              <img src={getImageUrl(n)} alt={`thumb ${n}`} className="h-full w-full object-cover" loading="lazy" />
              {viewed.has(n) && <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-verified shadow-[0_0_5px_rgba(74,222,128,0.8)]" />}
              <span className={`absolute bottom-0 inset-x-0 bg-black/70 font-mono text-[8px] text-center leading-relaxed ${active ? "text-accent" : "text-muted-foreground"}`}>{n}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default PageViewer;
