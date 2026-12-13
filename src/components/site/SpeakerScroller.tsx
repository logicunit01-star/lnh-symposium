"use client";
import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** 14 Dec 2026 (LNH Marketing): homepage speakers in one row, four cards wide on a desktop, scrolled sideways for the rest. */
export function SpeakerScroller({ children, count }: { children: React.ReactNode; count: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (dir: number) => { const el = ref.current; if (el) el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" }); };
  return (
    <div className="relative">
      <div ref={ref} className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-2" role="list" aria-label="Speakers">
        {children}
      </div>
      {count > 4 && (
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => go(-1)} aria-label="Previous speakers" className="grid h-11 w-11 place-items-center rounded-full border border-white/20 text-white hover:border-white/60"><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" onClick={() => go(1)} aria-label="More speakers" className="grid h-11 w-11 place-items-center rounded-full border border-white/20 text-white hover:border-white/60"><ChevronRight className="h-5 w-5" /></button>
        </div>
      )}
    </div>
  );
}
