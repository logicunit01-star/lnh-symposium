import { FileSpreadsheet, MessageSquareQuote } from "lucide-react";
import { WF_GROUPS, WF_NEGATIVE, WF_OVERALL, WF_SCALE } from "@/lib/workshop-feedback";
import type { workshopFeedbackFor } from "@/lib/workshop-feedback-view";
import { fmtDateTime } from "@/lib/utils";

type Data = Awaited<ReturnType<typeof workshopFeedbackFor>>;
const REC: Record<string, string> = { YES: "Yes", MAYBE: "Maybe", NO: "No" };

/** 21 Dec 2026 (LNH): what participants said about this workshop (Workshop Feedback Form), with names (not anonymous). */
export function ParticipantFeedback({ d, workshopId, attended }: { d: Data; workshopId: string; attended: number }) {
  let k = 0;
  const idx = WF_GROUPS.map((g) => g.items.map(() => k++));
  const pct = (x: number) => (d.n ? Math.round((x / d.n) * 100) : 0);
  return (
    <div id="participant-feedback" className="a-card scroll-mt-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-base font-bold"><MessageSquareQuote className="h-4 w-4 text-lnh-blue" />Participants&apos; feedback</h2>
        {d.n > 0 && <a href={`/api/admin/workshops/${workshopId}/feedback`} className="a-btn-ghost py-1.5 text-xs"><FileSpreadsheet className="h-3.5 w-3.5" />Excel</a>}
      </div>
      {!d.n ? <p className="mt-2 text-sm text-slate-500">No feedback yet. Participants fill in the Workshop Feedback Form after the workshop (it is needed for their certificate).</p> : <>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Responses</p><p className="mt-1 text-xl font-bold">{d.n}{attended > 0 && <span className="text-sm font-normal text-slate-500"> of {attended} attended</span>}</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Overall rating</p><p className="mt-1 text-xl font-bold">{d.overallAvg} / 5 <span className="text-sm font-normal text-slate-500">{WF_OVERALL[Math.round(d.overallAvg ?? 0) - 1] ?? ""}</span></p>
            <p className="text-xs text-slate-500">{WF_OVERALL.map((l, i) => `${l} ${d.overallCounts[i]}`).join(" · ")}</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Would recommend</p><p className="mt-1 text-xl font-bold">{pct(d.recommend.YES)}%</p>
            <p className="text-xs text-slate-500">Yes {d.recommend.YES} · Maybe {d.recommend.MAYBE} · No {d.recommend.NO}</p></div>
        </div>

        <div className="mt-4 grid gap-x-8 gap-y-3 lg:grid-cols-2">{WF_GROUPS.map((g, gi) => (
          <div key={g.title}>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{g.title}</p>
            <ol className="mt-1.5 space-y-1.5">{g.items.map((t, j) => { const i = idx[gi][j], a = d.statementAvg[i], neg = WF_NEGATIVE.includes(i); return (
              <li key={i} className="grid grid-cols-[1fr_90px_32px] items-center gap-2 text-xs">
                <span className="text-slate-600">{i + 1}. {t}{neg && <span className="text-slate-400"> (lower is better)</span>}</span>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${neg ? "bg-amber-500" : "bg-lnh-blue"}`} style={{ width: `${((a ?? 0) / 5) * 100}%` }} /></div>
                <b className="text-right">{a ?? "—"}</b>
              </li>
            ); })}</ol>
          </div>
        ))}</div>
        <p className="mt-2 text-xs text-slate-400">Averages on 1 = Strongly disagree … 5 = Strongly agree.</p>

        <div className="mt-4 overflow-x-auto">
          <table className="a-table">
            <thead><tr><th>Participant</th><th>Overall</th><th>Recommend</th><th>Comments</th></tr></thead>
            <tbody>{[...d.responses].reverse().map((r) => (
              <tr key={r.id}>
                <td className="text-sm"><b className="font-medium">{r.name}</b><p className="text-xs text-slate-400">{r.regNo}{r.contactOk ? " · happy to be contacted" : ""} · {fmtDateTime(r.at)}</p></td>
                <td className="whitespace-nowrap">{WF_OVERALL[r.overall - 1] ?? r.overall}</td>
                <td>{REC[r.recommend] ?? r.recommend}</td>
                <td className="max-w-md text-sm text-slate-600">
                  {r.comments ? <span className="whitespace-pre-line">“{r.comments}”</span> : <span className="text-slate-400">—</span>}
                  {r.answers && <details className="mt-1"><summary className="cursor-pointer text-xs font-semibold text-lnh-blue">All answers</summary>
                    <ol className="mt-1 space-y-0.5 text-xs">{r.answers.map((a, i) => <li key={i}>{i + 1}. {WF_GROUPS.flatMap((g) => g.items)[i]} <b>{a} ({WF_SCALE[a - 1]})</b></li>)}</ol>
                  </details>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </>}
    </div>
  );
}
