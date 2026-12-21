import "server-only";
import { listDepartments } from "./departments";
import { and, asc, eq, ne } from "drizzle-orm";
import { db, schema as s } from "./db";
import { getEvent } from "./event";

import { fmtDateTime, ymdPk } from "./utils";

/** Everything Form A needs: venues, theme weeks, date window, department suggestions. */
export async function formAContext() {
  const [ev, venues, depts] = await Promise.all([
    getEvent(),
    db.select().from(s.venues).where(and(eq(s.venues.active, true), ne(s.venues.usage, "SCIENTIFIC"))).orderBy(asc(s.venues.building), asc(s.venues.name)),
    listDepartments(),
  ]);
  // 21 Dec 2026 (LNH): "Workshop window opens / closes" is ONLY the period in which departments may submit workshop requests
  // (date and time). A workshop itself may be on any date from today. The committee is not bound by it.
  const sub = submissionWindow(ev);
  const window = { from: "", to: "", today: ymdPk(new Date()), closedOn: sub.closed ? sub.closesLabel : "", opensOn: sub.notYet ? sub.opensLabel : "" };
  return { ev, venues, depts, weeks: ev.themeWeeks, window };
}

/** 21 Dec 2026 (LNH): the department submission period from Event settings ("Workshop window opens / closes"). */
export function submissionWindow(ev: { workshopStart: Date | null; workshopEnd: Date | null }, now = Date.now()) {
  const notYet = !!ev.workshopStart && now < ev.workshopStart.getTime();
  const closed = !!ev.workshopEnd && now > ev.workshopEnd.getTime();
  return { open: !notYet && !closed, notYet, closed, opensLabel: ev.workshopStart ? fmtDateTime(ev.workshopStart) : "", closesLabel: ev.workshopEnd ? fmtDateTime(ev.workshopEnd) : "" };
}
