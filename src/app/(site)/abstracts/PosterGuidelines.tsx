"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Presentation } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 14 Dec 2026 (LNH): technical guidelines for the e-poster, with the template and a sample to download. Hidden until the author
 * picks "Poster" (or "Either") in the form; always shown to an author whose abstract has been accepted as a poster (they need the template).
 */
export const POSTER_PREF_EVENT = "lnh:abstract-pref";
const RULES: [string, string][] = [
  ["File format", "PDF (1 page recommended)."],
  ["Orientation", "Use PowerPoint to create the document in a 16:9 landscape layout, then save it as a PDF."],
  ["Restrictions", "Hyperlinks, animations, animated images and embedded videos are not allowed."],
  ["QR codes", "May be included."],
  ["Image and table quality", "Ensure a minimum resolution of 200 dpi for images and tables, maintaining high picture quality."],
  ["Layout", "Avoid overlapping objects and layers, as only the final visible state will be displayed."],
  ["File size", "Should be under 5 MB."],
  ["Template", "A template is available to download below if needed."],
];

export function PosterGuidelines({ always }: { always?: boolean }) {
  const [show, setShow] = useState(!!always);
  const [open, setOpen] = useState(true);
  const [flash, setFlash] = useState(false);
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const v = (e as CustomEvent<string>).detail;
      if (v === "POSTER" || v === "EITHER") { setShow(true); setOpen(true); setFlash(true); setTimeout(() => setFlash(false), 1600); }
      else if (!always) setShow(false);
    };
    window.addEventListener(POSTER_PREF_EVENT, on);
    return () => window.removeEventListener(POSTER_PREF_EVENT, on);
  }, [always]);
  if (!show) return null;
  return (
    <details ref={ref} id="poster-guidelines" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
      className={cn("card scroll-mt-28 p-6 transition", flash && "ring-2 ring-lnh-sky")}>
      <summary className="flex cursor-pointer list-none items-start gap-3">
        <Presentation className="mt-0.5 h-6 w-6 shrink-0 text-lnh-sky" />
        <span><span className="block font-display text-lg font-semibold text-white">Technical guidelines for poster submission</span>
          <span className="text-xs text-slate-400">{open ? "For abstracts presented as an e-poster" : "Show the e-poster guidelines and templates"}</span></span>
      </summary>
      <p className="mt-4 text-sm text-slate-300">Please submit the e-poster as a PDF file in landscape format, following these guidelines, once your abstract for poster presentation is approved.</p>
      <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-sm text-slate-400">
        {RULES.map(([k, v]) => <li key={k}><span className="font-semibold text-slate-200">{k}:</span> {v}</li>)}
      </ol>
      <div className="mt-5 space-y-2">
        <a href="/abstracts/lnh-symposium-eposter-template.pptx" download className="btn-ghost btn-sm w-full justify-start"><Download className="h-4 w-4" />E-poster template (PowerPoint, 16:9)</a>
        <a href="/abstracts/lnh-symposium-eposter-sample.pdf" download className="btn-ghost btn-sm w-full justify-start"><Download className="h-4 w-4" />Sample e-poster (PDF)</a>
      </div>
    </details>
  );
}
