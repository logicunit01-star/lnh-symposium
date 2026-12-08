"use client";
import { useState } from "react";
import { Plus, X } from "lucide-react";

/**
 * 8 Dec 2026 (LNH): the HOD invites the workshop's facilitators by email. The text is the "Invitation to workshop facilitators"
 * template (Admin → Automated emails); the HOD only types each facilitator's name and email. Names start from Form A.
 */
export function FacilitatorInvite({ action, names, canCc, max = 12 }: { action: (f: FormData) => void; names: string[]; canCc: boolean; max?: number }) {
  const [rows, setRows] = useState(names.length ? names.slice(0, max).map((n) => ({ name: n, email: "" })) : [{ name: "", email: "" }]);
  const set = (i: number, k: "name" | "email", v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <form action={action} className="space-y-3">
      <ol className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input name="facName" value={r.name} onChange={(e) => set(i, "name", e.target.value)} maxLength={120} className="a-input" placeholder="Prof. Dr. Firstname Lastname" aria-label={`Facilitator ${i + 1} name`} />
            <input name="facEmail" type="email" value={r.email} onChange={(e) => set(i, "email", e.target.value)} maxLength={200} className="a-input" placeholder="name@example.com (leave empty to skip)" aria-label={`Facilitator ${i + 1} email`} />
            <button type="button" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [{ name: "", email: "" }]))} className="self-center rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600" aria-label={`Remove facilitator ${i + 1}`}><X className="h-4 w-4" /></button>
          </li>
        ))}
      </ol>
      {rows.length < max && <button type="button" onClick={() => setRows((r) => [...r, { name: "", email: "" }])} className="a-btn-ghost py-1.5 text-xs"><Plus className="h-4 w-4" />Add another</button>}
      <p className="text-xs text-slate-500">Only rows with an email are sent. Each facilitator gets the invitation addressed to the name typed here (include the title, e.g. Prof. Dr.). Emails are not saved on the workshop; they are kept in the sent log.</p>
      {canCc && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ccMe" defaultChecked />Send me a copy of each invitation</label>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" required />I have checked the names and email addresses; send the invitations now</label>
      <button className="a-btn-red">Send invitations</button>
    </form>
  );
}
