import { apiUser, staffScope } from "@/lib/auth";
import { wpWorkshops } from "@/lib/wp";
import { workshopFeedbackFor } from "@/lib/workshop-feedback-view";
import { WF_NEGATIVE, WF_OVERALL, WF_STATEMENTS } from "@/lib/workshop-feedback";
import { recordsSheet, xlsxResponse } from "@/lib/xlsx";
import { fmtDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** 21 Dec 2026 (LNH): participants' feedback on one workshop as Excel, with names; same access as the workshop page. */
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const u = await apiUser("workshops");
  if (!u) return new Response("Forbidden", { status: 403 });
  const row = (await wpWorkshops(await staffScope(u))).find((r) => r.w.id === params.id);
  if (!row || row.w.status !== "APPROVED") return new Response("Not found", { status: 404 });
  const { w } = row;
  const d = await workshopFeedbackFor(w.id);
  const REC: Record<string, string> = { YES: "Yes", MAYBE: "Maybe", NO: "No" };
  const sub = `${w.workshopNo ? `${w.workshopNo} · ` : ""}${w.department ?? ""} · ${d.n} response${d.n === 1 ? "" : "s"} · generated ${fmtDateTime(new Date())}`;
  const responses = d.responses.map((r) => ({
    Submitted: r.at, Participant: r.name, "Reg no": r.regNo, Phone: r.phone, Email: r.email,
    "Overall rating": WF_OVERALL[r.overall - 1] ?? r.overall, "Would recommend": REC[r.recommend] ?? r.recommend, "Happy to be contacted": r.contactOk ? "Yes" : "No", Comments: r.comments,
    ...Object.fromEntries(WF_STATEMENTS.map((t, i) => [`Q${i + 1} ${t}`, r.answers?.[i] ?? ""])),
  }));
  const summary = [
    { Item: "Responses", Value: d.n },
    { Item: "Overall rating (average, 1-5)", Value: d.overallAvg ?? "" },
    ...WF_OVERALL.map((l, i) => ({ Item: `Overall: ${l}`, Value: d.overallCounts[i] })),
    { Item: "Would recommend: Yes", Value: d.recommend.YES }, { Item: "Would recommend: Maybe", Value: d.recommend.MAYBE }, { Item: "Would recommend: No", Value: d.recommend.NO },
    ...WF_STATEMENTS.map((t, i) => ({ Item: `Q${i + 1} ${t}${WF_NEGATIVE.includes(i) ? " (lower is better)" : ""}`, Value: d.statementAvg[i] ?? "" })),
  ];
  const safe = (w.workshopNo || "workshop").replace(/[^\w-]/g, "");
  return xlsxResponse(`${safe}-participant-feedback.xlsx`, [
    recordsSheet("Summary", summary, { title: `Participants' feedback: ${w.title}`, subtitle: sub }),
    recordsSheet("Responses", responses.length ? responses : [{ Note: "No feedback yet." }], { title: `Participants' feedback: ${w.title}`, subtitle: sub }),
  ]);
}
