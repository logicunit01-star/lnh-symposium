import { MessageSquareText } from "lucide-react";
import { OF_FORMAT, OF_FUTURE, OF_GROUPS, OF_OVERALL, OF_SCALE, OF_SUBMITTER, ofLabel } from "@/lib/organizer-feedback";
import { fmtDateTime } from "@/lib/utils";
import { ScrollTo } from "@/components/admin/ScrollTo";

type Fb = { format: string | null; submittedByName: string; submittedByRole: string; answers: (number | null)[]; overall: number; future: string; comments: string | null; userName: string | null; createdAt: Date; updatedAt: Date };

const ERR: Record<string, string> = {
  scope: "Only the Head or Coordinator of this workshop's own department can submit the organizer feedback.",
  early: "The organizer feedback opens when the workshop has ended.",
  row: "Please rate statement", overall: "Choose the overall support rating.", future: "Answer whether you would conduct future workshops with this support setup.",
  name: "Enter the name of the person submitting the form.",
};

/** 18 Dec 2026 (LNH): Departmental Workshop Feedback Form (for HODs / organizing departments), on the workshop page. */
export function OrganizerFeedback({ action, fb, canSubmit, ended, endsLabel, mode, userName, err, n, saved }: {
  action: (f: FormData) => Promise<void>; fb: Fb | null; canSubmit: boolean; ended: boolean; endsLabel: string; mode: string;
  userName: string; err?: string; n?: string; saved?: string;
}) {
  let k = 0;
  const idx = OF_GROUPS.map((g) => g.items.map(() => k++));
  const Head = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-display text-base font-bold"><MessageSquareText className="h-4 w-4 text-lnh-blue" />Organizer feedback (HOD / organizing department)</h2>
      {fb ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">Submitted {fmtDateTime(fb.updatedAt)}</span>
        : ended ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Waiting for the department</span>
        : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">Opens after the workshop</span>}
    </div>
  );

  if (!canSubmit || !ended) {
    return (
      <div id="organizer-feedback" className="a-card scroll-mt-6 p-5">
        {Head}
        {!ended ? <p className="mt-2 text-sm text-slate-500">{canSubmit ? "Your department fills in" : "The organizing department fills in"} the Departmental Workshop Feedback Form once the workshop has ended ({endsLabel}). The committee sees it on Live feedback.</p>
          : !fb ? <p className="mt-2 text-sm text-slate-500">The organizing department has not submitted its feedback yet.</p>
          : <ReadOnly fb={fb} idx={idx} />}
      </div>
    );
  }

  const v = (i: number) => (fb ? (fb.answers[i] === null ? "NA" : String(fb.answers[i])) : "");
  return (
    <div id="organizer-feedback" className="a-card scroll-mt-6 p-5">
      {Head}
      <p className="mt-1 text-sm text-slate-600">How did the Workshop Committee and the allied departments support your workshop? Your answers go to the committee (Live feedback). {fb ? "You can change and resubmit them." : ""}</p>
      {(saved || err) && <ScrollTo id="organizer-feedback" />}
      {saved && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{saved === "updated" ? "Your feedback was updated." : "Thank you. Your feedback was sent to the Workshop Committee."}</p>}
      {err && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{err === "row" ? `${ERR.row} ${n ?? ""}.` : ERR[err] ?? "Not saved."}</p>}
      <form action={action} className="mt-4 space-y-5">
        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">A. Workshop and submitter</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <div><label className="a-label" htmlFor="of-format">Format</label>
              <select id="of-format" name="format" className="a-input" defaultValue={fb?.format ?? mode}>{OF_FORMAT.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></div>
            <div><label className="a-label" htmlFor="of-name">Submitted by</label><input id="of-name" name="byName" required minLength={3} maxLength={120} className="a-input" defaultValue={fb?.submittedByName ?? userName} /></div>
            <div><label className="a-label" htmlFor="of-role">As</label>
              <select id="of-role" name="byRole" className="a-input" defaultValue={fb?.submittedByRole ?? "HOD"}>{OF_SUBMITTER.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">B. Allied support and workshop operations</legend>
          <p className="mt-1 text-xs text-slate-500">1 = Strongly disagree · 2 = Disagree · 3 = Neutral · 4 = Agree · 5 = Strongly agree · N/A where it does not apply. One answer per row.</p>
          <div className="mt-2 overflow-x-auto">
            <table className="a-table min-w-[640px]">
              <thead><tr><th>Statement</th>{[1, 2, 3, 4, 5].map((x) => <th key={x} className="w-10 text-center" title={OF_SCALE[x - 1]}>{x}</th>)}<th className="w-10 text-center">N/A</th></tr></thead>
              {OF_GROUPS.map((g, gi) => (
                <tbody key={g.title}>
                  <tr><td colSpan={7} className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">{gi + 1}. {g.title}</td></tr>
                  {g.items.map((it, j) => { const i = idx[gi][j]; return (
                    <tr key={i}>
                      <td className="text-sm text-slate-700">{i + 1}. {it.text}</td>
                      {[1, 2, 3, 4, 5].map((x) => <td key={x} className="text-center"><input type="radio" name={`q${i}`} value={x} required defaultChecked={v(i) === String(x)} aria-label={`${i + 1}: ${OF_SCALE[x - 1]}`} className="h-4 w-4 accent-lnh-blue" /></td>)}
                      <td className="text-center">{it.na ? <input type="radio" name={`q${i}`} value="NA" defaultChecked={v(i) === "NA"} aria-label={`${i + 1}: not applicable`} className="h-4 w-4 accent-slate-500" /> : <span className="text-slate-300">—</span>}</td>
                    </tr>
                  ); })}
                </tbody>
              ))}
            </table>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">C. Overall assessment</legend>
          <p className="mt-2 text-sm text-slate-700">Overall support rating</p>
          <div className="mt-1 flex flex-wrap gap-2">{OF_OVERALL.map((l, x) => (
            <label key={l} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm has-[:checked]:border-lnh-blue has-[:checked]:bg-sky-50"><input type="radio" name="overall" value={x + 1} required defaultChecked={fb?.overall === x + 1} className="accent-lnh-blue" />{l}</label>
          ))}</div>
          <p className="mt-3 text-sm text-slate-700">Would you conduct future workshops with this support setup?</p>
          <div className="mt-1 flex flex-wrap gap-2">{OF_FUTURE.map(([a, l]) => (
            <label key={a} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm has-[:checked]:border-lnh-blue has-[:checked]:bg-sky-50"><input type="radio" name="future" value={a} required defaultChecked={fb?.future === a} className="accent-lnh-blue" />{l}</label>
          ))}</div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">D. Additional comments or suggestions</legend>
          <textarea name="comments" rows={4} maxLength={3000} className="a-input mt-2" defaultValue={fb?.comments ?? ""} placeholder="Optional" />
        </fieldset>
        <button className="a-btn-primary">{fb ? "Update feedback" : "Submit feedback to the committee"}</button>
      </form>
    </div>
  );
}

function ReadOnly({ fb, idx }: { fb: Fb; idx: number[][] }) {
  return (
    <div className="mt-3 space-y-3 text-sm">
      <p className="text-slate-600">By <b>{fb.submittedByName}</b> ({ofLabel(OF_SUBMITTER, fb.submittedByRole)}){fb.format ? ` · Format: ${ofLabel(OF_FORMAT, fb.format)}` : ""} · Overall support: <b>{OF_OVERALL[fb.overall - 1]}</b> · Future workshops with this setup: <b>{ofLabel(OF_FUTURE, fb.future)}</b></p>
      <table className="a-table"><tbody>
        {OF_GROUPS.map((g, gi) => g.items.map((it, j) => { const i = idx[gi][j]; const a = fb.answers[i]; return (
          <tr key={i}><td className="text-slate-700">{i + 1}. {it.text}{it.negative && <span className="text-xs text-slate-400"> (lower is better)</span>}</td><td className="w-28 text-right font-semibold">{a === null || a === undefined ? "N/A" : `${a} · ${OF_SCALE[a - 1]}`}</td></tr>
        ); }))}
      </tbody></table>
      {fb.comments && <p className="whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-slate-700">“{fb.comments}”</p>}
    </div>
  );
}
