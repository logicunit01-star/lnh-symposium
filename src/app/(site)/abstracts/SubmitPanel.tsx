"use client";
import { useEffect, useState } from "react";
import { ChevronUp, FilePlus2 } from "lucide-react";

/**
 * 14 Dec 2026 (LNH): the submission form is no longer always open. A card with a button opens it; the
 * "Submit another abstract" links (#submit-abstract) open it too.
 */
export function SubmitPanel({ children, hasAbstracts }: { children: React.ReactNode; hasAbstracts: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => { if (window.location.hash === "#submit-abstract") { setOpen(true); setTimeout(() => document.getElementById("submit-abstract")?.scrollIntoView({ behavior: "smooth" }), 50); } };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);
  const start = () => { setOpen(true); setTimeout(() => document.getElementById("submit-abstract")?.scrollIntoView({ behavior: "smooth" }), 50); };
  return (
    <div id="submit-abstract" className="scroll-mt-28">
      {!open ? (
        <div className="hud flex flex-col items-start gap-5 p-8 sm:flex-row sm:items-center">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-lnh-sky/15 text-lnh-sky"><FilePlus2 className="h-7 w-7" /></span>
          <div className="flex-1">
            <h2 className="font-display text-2xl font-bold text-white">{hasAbstracts ? "Submit another abstract" : "Submit your abstract"}</h2>
            <p className="mt-1 text-sm text-slate-400">Please read the guidelines first. Keep your title, author and co-author details, and your abstract text ready; it takes about 10 minutes.</p>
          </div>
          <button type="button" onClick={start} className="btn-primary shrink-0">{hasAbstracts ? "Submit another abstract" : "Start submission"}</button>
        </div>
      ) : null}
      {!open && (
        <ol className="mt-6 grid gap-4 sm:grid-cols-2">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="card flex gap-4 p-5">
              <span className="mono grid h-9 w-9 shrink-0 place-items-center rounded-full border border-lnh-sky/40 text-sm font-bold text-lnh-sky">{i + 1}</span>
              <span><span className="block font-semibold text-white">{t}</span><span className="mt-1 block text-sm text-slate-400">{d}</span></span>
            </li>
          ))}
        </ol>
      )}
      {open && (
        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="mono text-xs uppercase tracking-[0.2em] text-slate-400">New abstract submission</p>
            <button type="button" onClick={() => { setOpen(false); if (window.location.hash) history.replaceState(null, "", window.location.pathname); }} className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ChevronUp className="h-4 w-4" />Close the form</button>
          </div>
          {children}
        </div>
      )}
    </div>
  );
}

const STEPS: [string, string][] = [
  ["Read the guidelines", "Check the word limits for your abstract type, and the ePoster guidelines if you prefer a poster."],
  ["Submit", "Fill in the form. You get an abstract ID and a confirmation email straight away."],
  ["Department review", "The relevant speciality / department reviews it. Follow its status on this page."],
  ["Decision by email", "Accepted abstracts are presented orally or as an ePoster; the email explains the next steps."],
];
