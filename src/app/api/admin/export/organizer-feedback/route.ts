import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { recordsSheet, xlsxResponse } from "@/lib/xlsx";
import { getEvent } from "@/lib/event";
import { fmtDateTime } from "@/lib/utils";
import { OF_FORMAT, OF_FUTURE, OF_ITEMS, OF_OVERALL, OF_SUBMITTER, ofAverages, ofLabel } from "@/lib/organizer-feedback";

export const dynamic = "force-dynamic";

/** 18 Dec 2026 (LNH): organizer (HOD) feedback on the workshops as Excel: one row per workshop + statement averages. Perm "feedback". */
export async function GET() {
  if (!(await apiUser("feedback"))) return new Response("Forbidden", { status: 403 });
  const rows = await db.select({ f: s.organizerFeedback, w: s.sessions }).from(s.organizerFeedback)
    .innerJoin(s.sessions, eq(s.sessions.id, s.organizerFeedback.sessionId)).orderBy(asc(s.sessions.startsAt));
  const out = rows.map(({ f, w }) => ({
    "Workshop no.": w.workshopNo ?? "", Workshop: w.title, Department: w.department ?? "", "Date & time": `${fmtDateTime(w.startsAt)} - ${fmtDateTime(w.endsAt)}`,
    Format: ofLabel(OF_FORMAT, f.format), "Submitted by": f.submittedByName, As: ofLabel(OF_SUBMITTER, f.submittedByRole),
    ...Object.fromEntries(OF_ITEMS.map((it, i) => [`Q${i + 1} ${it.text}${it.negative ? " (lower is better)" : ""}`, f.answers[i] ?? "N/A"])),
    "Overall support": OF_OVERALL[f.overall - 1] ?? "", "Future workshops with this setup": ofLabel(OF_FUTURE, f.future),
    Comments: f.comments ?? "", "Submitted / updated": f.updatedAt, "Login used": f.userName ?? "",
  }));
  const avg = ofAverages(rows.map((r) => r.f.answers));
  const summary = OF_ITEMS.map((it, i) => ({ "#": i + 1, Statement: it.text, "Lower is better": it.negative ? "Yes" : "", "Average (1-5)": avg[i] ?? "", Rated: rows.filter((r) => typeof r.f.answers[i] === "number").length, "N/A": rows.filter((r) => r.f.answers[i] === null).length }));
  const ev = await getEvent();
  const sub = `${rows.length} response${rows.length === 1 ? "" : "s"} · generated ${fmtDateTime(new Date())}`;
  return xlsxResponse(`organizer-feedback-${new Date().toISOString().slice(0, 10)}.xlsx`, [
    recordsSheet("Organizer feedback", out.length ? out : [{ Note: "No organizer feedback yet." }], { title: `${ev.name}: organizer feedback on workshops`, subtitle: sub }),
    recordsSheet("Statement averages", rows.length ? summary : [{ Note: "No organizer feedback yet." }], { title: `${ev.name}: organizer feedback averages`, subtitle: sub }),
  ]);
}
