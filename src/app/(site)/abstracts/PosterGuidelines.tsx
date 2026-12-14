"use client";
import { useEffect, useState } from "react";
import { Download, Presentation } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 14 Dec 2026 (LNH): technical guidelines for the ePoster, always shown under the abstract guidelines (like them), with the
 * PowerPoint template and a JPEG sample to download. Wording comes from Event settings. Picking "Poster" or "Either" in the form
 * briefly highlights the card.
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

export function PosterGuidelines({ title, intro, points, outro }: { title: string; intro: string; points: string[]; outro: string }) {
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      const v = (e as CustomEvent<string>).detail;
      if (v === "POSTER" || v === "EITHER") { setFlash(true); setTimeout(() => setFlash(false), 1600); }
    };
    window.addEventListener(POSTER_PREF_EVENT, on);
    return () => window.removeEventListener(POSTER_PREF_EVENT, on);
  }, []);
  return (
    <div id="poster-guidelines" className={cn("card scroll-mt-28 p-6 transition", flash && "ring-2 ring-lnh-sky")}>
      <Presentation className="h-6 w-6 text-lnh-sky" />
      <h2 className="mt-4 font-display text-lg font-semibold text-white">{title}</h2>
      {intro && <p className="mt-3 text-sm text-slate-300">{intro}</p>}
      <ul className="mt-3 list-disc space-y-1.5 pl-4 text-sm text-slate-400">
        {points.map((x, i) => { const m = x.match(/^([^:]{2,40}):\s*(.+)$/); return <li key={i}>{m ? <><span className="font-semibold text-slate-200">{m[1]}:</span> {m[2]}</> : x}</li>; })}
      </ul>
      {outro && <p className="mt-3 text-sm text-slate-300">{outro}</p>}
      <div className="mt-5 space-y-2">
        <a href="/abstracts/lnh-symposium-eposter-template.pptx" download className="btn-ghost btn-sm w-full justify-start"><Download className="h-4 w-4" />ePoster template (PowerPoint, 16:9)</a>
        <a href="/abstracts/lnh-symposium-eposter-sample.jpg" download className="btn-ghost btn-sm w-full justify-start"><Download className="h-4 w-4" />ePoster sample (JPEG)</a>
      </div>
    </div>
  );
}
