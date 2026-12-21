import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "./db";
import { WF_OVERALL, WF_STATEMENTS } from "./workshop-feedback";
/** 21 Dec 2026 (LNH): participants' feedback on one workshop, for its own department (HOD / coordinator) and the committee.
 *  Not anonymous (LNH decision): each response shows the participant's name and registration number. */
export async function workshopFeedbackFor(sessionId: string) {
  const rows = await db.select({ f: s.feedback, title: s.registrations.title, first: s.registrations.firstName, last: s.registrations.lastName, reg: s.registrations.regNo, phone: s.registrations.phone, email: s.registrations.email })
    .from(s.feedback).leftJoin(s.registrations, eq(s.registrations.id, s.feedback.registrationId))
    .where(eq(s.feedback.sessionId, sessionId)).orderBy(asc(s.feedback.createdAt));
  const responses = rows.map(({ f, title, first, last, reg, phone, email }) => ({
    id: f.id, at: f.createdAt, name: first ? [title, first, last].filter(Boolean).join(" ") : "(not linked to a registration)", regNo: reg ?? f.regNo ?? "", phone: phone ?? "", email: email ?? "",
    answers: Array.isArray(f.answers) && f.answers.length === WF_STATEMENTS.length ? (f.answers as number[]) : null,
    overall: f.overall, recommend: f.recommendChoice ?? (f.recommend ? "YES" : "NO"), contactOk: !!f.contactOk, comments: f.comments ?? "",
  }));
  const withAnswers = responses.filter((r) => r.answers);
  const statementAvg = WF_STATEMENTS.map((_, i) => withAnswers.length ? Math.round((withAnswers.reduce((t, r) => t + r.answers![i], 0) / withAnswers.length) * 10) / 10 : null);
  const n = responses.length;
  const overallAvg = n ? Math.round((responses.reduce((t, r) => t + r.overall, 0) / n) * 10) / 10 : null;
  const overallCounts = WF_OVERALL.map((_, i) => responses.filter((r) => r.overall === i + 1).length);
  const rec = (k: string) => responses.filter((r) => r.recommend === k).length;
  return { responses, statementAvg, overallAvg, overallCounts, recommend: { YES: rec("YES"), MAYBE: rec("MAYBE"), NO: rec("NO") }, n };
}
