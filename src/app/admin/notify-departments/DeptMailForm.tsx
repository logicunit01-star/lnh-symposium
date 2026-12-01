"use client";
import { useRef, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { AlertTriangle, Send, Users } from "lucide-react";
import { previewDeptMail, sendDeptMail } from "./actions";

type Preview = Awaited<ReturnType<typeof previewDeptMail>>;
const TEMPLATES = {
  WORKSHOPS: {
    label: "Review workshop requests (WP data)",
    subject: "Please review your pre-symposium workshop requests",
    body: "Dear {{name}},\n\nThe Workshop Committee requests you to review the pre-symposium workshop requests of {{department}} on the symposium portal, and to complete or correct any details: title, flyer summary, Workshop Director and facilitators, date, time, venue and seat cap.\n\nPlease preview the flyer of each workshop and make the changes by [date].\n\nRegards,\n{{sender}}\nWorkshop Committee, 9th LNH Symposium",
  },
  SCIENTIFIC: {
    label: "Review scientific sessions",
    subject: "Please review your scientific session details",
    body: "Dear {{name}},\n\nThe Scientific Committee requests you to review the scientific sessions of {{department}} on the symposium portal: session format, chairs, speakers, talk titles and timings.\n\nPlease complete or correct the details by [date].\n\nRegards,\n{{sender}}\nScientific Committee, 9th LNH Symposium",
  },
  GENERAL: { label: "General message", subject: "", body: "Dear {{name}},\n\n\n\nRegards,\n{{sender}}" },
} as const;
type Topic = keyof typeof TEMPLATES;

function SendButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="a-btn-red"><Send className="h-4 w-4" />{pending ? "Sending…" : "Send now"}</button>;
}

export function DeptMailForm({ departments, groups, roles, defaultTopic, sender }: {
  departments: string[]; groups: Record<string, string>; roles: Record<string, string>; defaultTopic: Topic; sender: string;
}) {
  const [state, run] = useFormState(async (_: { error?: string; n: number } | null, f: FormData) => {
    const r = await sendDeptMail(f);
    return r?.error ? { error: r.error, n: Date.now() } : null;
  }, null);
  const form = useRef<HTMLFormElement>(null);
  const [topic, setTopic] = useState<Topic>(defaultTopic);
  const [subject, setSubject] = useState<string>(TEMPLATES[defaultTopic].subject);
  const [body, setBody] = useState<string>(TEMPLATES[defaultTopic].body);
  const [group, setGroup] = useState(defaultTopic === "SCIENTIFIC" ? "SCI" : "WS_ANY");
  const [preview, setPreview] = useState<Preview | null>(null), [busy, setBusy] = useState(false);
  const pickTopic = (t: Topic) => { setTopic(t); setSubject(TEMPLATES[t].subject); setBody(TEMPLATES[t].body); setGroup(t === "SCIENTIFIC" ? "SCI" : t === "WORKSHOPS" ? "WS_ANY" : "ALL"); setPreview(null); };
  const check = async () => { if (!form.current) return; setBusy(true); try { setPreview(await previewDeptMail(new FormData(form.current))); } finally { setBusy(false); } };

  return (
    <form ref={form} action={run} onChange={() => setPreview(null)} className="space-y-5">
      {state?.error && <p role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{state.error}</p>}
      <div>
        <p className="a-label">Purpose</p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(TEMPLATES) as Topic[]).map((t) => (
            <label key={t} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${topic === t ? "border-lnh-blue bg-lnh-blue/10 font-semibold text-lnh-blue" : "border-slate-200 text-slate-600"}`}>
              <input type="radio" name="topic" value={t} checked={topic === t} onChange={() => pickTopic(t)} className="sr-only" />{TEMPLATES[t].label}</label>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="a-label" htmlFor="dm-group">Departments</label>
          <select id="dm-group" name="group" value={group} onChange={(e) => setGroup(e.target.value)} className="a-input">
            {Object.entries(groups).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div><p className="a-label">Send to</p>
          <div className="space-y-1 text-sm">
            {Object.entries(roles).map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="role" value={k} defaultChecked={k !== "COORDINATOR"} />{l}</label>)}
            <label className="flex items-center gap-2"><input type="checkbox" name="official" />Department official email</label>
          </div></div>
      </div>
      {group === "PICK" && (
        <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 p-2">
          <div className="grid gap-1 sm:grid-cols-2">{departments.map((d) => <label key={d} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50"><input type="checkbox" name="dept" value={d} />{d}</label>)}</div>
        </div>
      )}

      <div><label className="a-label" htmlFor="dm-subject">Subject</label>
        <input id="dm-subject" name="subject" required maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} className="a-input" /></div>
      <div><label className="a-label" htmlFor="dm-body">Message</label>
        <textarea id="dm-body" name="body" required rows={11} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} className="a-input" />
        <p className="mt-1 text-xs text-slate-500">Filled in for each person: <code>{"{{name}}"}</code> their name, <code>{"{{department}}"}</code> their department(s), <code>{"{{sender}}"}</code> {sender}, <code>{"{{link}}"}</code> the portal page. The email has a button to the portal page{topic === "GENERAL" ? "" : topic === "WORKSHOPS" ? " (Workshop Programme)" : " (Session Agenda)"}. Replies come to your email.</p></div>
      {topic !== "GENERAL" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="includeList" defaultChecked />Add each department&apos;s list of {topic === "WORKSHOPS" ? "workshop requests (WS number, title, status)" : "scientific sessions (title, status)"} to its email</label>}

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <button type="button" onClick={check} disabled={busy} className="a-btn-ghost"><Users className="h-4 w-4" />{busy ? "Checking…" : "Show recipients"}</button>
        {preview && (
          <div className="mt-3 text-sm">
            <p className="font-semibold text-slate-800">{preview.recipients.length} recipient{preview.recipients.length === 1 ? "" : "s"} in {preview.departments} department{preview.departments === 1 ? "" : "s"}</p>
            <ul className="mt-2 max-h-56 divide-y divide-slate-200 overflow-y-auto rounded border border-slate-200 bg-white">
              {preview.recipients.map((r) => <li key={r.email} className="px-3 py-1.5"><b className="text-slate-800">{r.name}</b> <span className="text-slate-500">{r.email} · {r.via}</span><br /><span className="text-xs text-slate-500">{r.departments.join(", ")}</span></li>)}
              {!preview.recipients.length && <li className="px-3 py-2 text-slate-500">Nobody matches: no active department logins (or department emails) for this choice.</li>}
            </ul>
          </div>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" required />I have checked the recipients and the text; send it now</label>
      <SendButton />
    </form>
  );
}
