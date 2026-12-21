"use client";
import { useEffect, useRef, useState, type FormHTMLAttributes, type ReactNode } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";

/**
 * 21 Dec 2026: Event settings form. The Save bar stays at the bottom of the screen; the button shows "Saving…" and cannot be
 * pressed twice; after saving it says when (the page does not reload or jump); a problem is shown in the bar and nothing is lost.
 * Unsaved changes are marked, and the browser asks before leaving the page with unsaved changes.
 */
export type SaveResult = { ok?: boolean; error?: string } | null | undefined | void;

export function SettingsForm({ action, children, ...rest }: { action: (f: FormData) => Promise<SaveResult>; children: ReactNode } & Omit<FormHTMLAttributes<HTMLFormElement>, "action">) {
  const [state, run] = useFormState(async (_: { ok?: boolean; error?: string; at: number } | null, f: FormData) => {
    try {
      const r = await action(f);
      return r && "error" in r && r.error ? { error: r.error, at: Date.now() } : { ok: true, at: Date.now() };
    } catch {
      return { error: "Could not save. Check your connection and try again.", at: Date.now() };
    }
  }, null);
  const [dirty, setDirty] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state?.ok) setDirty(false); }, [state]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  return (
    <form action={run} onChange={() => setDirty(true)} {...rest}>
      {children}
      <div ref={bar} className="sticky bottom-0 z-20 -mx-6 -mb-6 mt-2 flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-slate-200 bg-white/95 px-6 py-3 shadow-[0_-6px_16px_-10px_rgba(15,23,42,0.25)] backdrop-blur sm:col-span-2">
        <SaveButton />
        <Status state={state} dirty={dirty} />
      </div>
    </form>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button className="a-btn-primary min-w-[150px] justify-center disabled:cursor-wait disabled:opacity-70" disabled={pending} aria-busy={pending}>
      {pending ? <><Loader2 className="h-4 w-4 animate-spin" />Saving…</> : "Save settings"}
    </button>
  );
}

function Status({ state, dirty }: { state: { ok?: boolean; error?: string; at: number } | null; dirty: boolean }) {
  const { pending } = useFormStatus();
  if (pending) return <span className="text-sm text-slate-500">Saving and updating the website…</span>;
  if (state?.error) return <span role="alert" className="flex items-center gap-1.5 text-sm text-rose-700"><AlertTriangle className="h-4 w-4" />{state.error} Nothing was saved.</span>;
  if (dirty) return <span className="text-sm font-medium text-amber-700">Unsaved changes</span>;
  if (state?.ok) return <span role="status" className="flex items-center gap-1.5 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" />Saved at {new Date(state.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" })}. The website is updated.</span>;
  return <span className="text-sm text-slate-500">Changes apply to the website when you save.</span>;
}

/** A submit button that shows a spinner and cannot be pressed twice while its form is saving. */
export function PendingButton({ children, className = "a-btn-primary" }: { children: ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return <button className={`${className} disabled:cursor-wait disabled:opacity-70`} disabled={pending} aria-busy={pending}>{pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}{children}</button>;
}
