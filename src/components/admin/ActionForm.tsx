"use client";
import { useEffect, useRef, useState, type FormHTMLAttributes, type ReactNode } from "react";
import { useFormState } from "react-dom";
import { AlertTriangle, X } from "lucide-react";

/**
 * A form whose server action reports a problem back instead of reloading the page (30 Nov 2026): what was typed stays
 * in the form, the message shows at the top of the form, and the person fixes it and saves again, or presses Reset to go
 * back to the saved values. On success the action redirects as before.
 * The action returns { error } for a problem; anything else (or a redirect) is success.
 */
export type ActionResult = { error?: string } | null | undefined | void;

export function ActionForm({ action, children, ...rest }: { action: (f: FormData) => Promise<ActionResult>; children: ReactNode } & Omit<FormHTMLAttributes<HTMLFormElement>, "action">) {
  const [state, run] = useFormState(async (_: { error?: string; n: number } | null, f: FormData) => {
    const r = await action(f);
    return r && "error" in r && r.error ? { error: r.error, n: Date.now() } : null;
  }, null);
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    setShown(!!state?.error);
    if (state?.error) box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [state]);
  return (
    <form action={run} onReset={() => setShown(false)} {...rest}>
      {shown && state?.error && (
        <p ref={box} role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{state.error}<span className="block text-xs text-rose-700/80">Nothing was saved. Correct it and save again, or press Reset to go back to the saved values.</span></span>
          <button type="button" onClick={() => setShown(false)} aria-label="Hide message" className="rounded p-0.5 hover:bg-rose-100"><X className="h-4 w-4" /></button>
        </p>
      )}
      {children}
    </form>
  );
}
