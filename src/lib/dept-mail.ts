import "server-only";
import { and, eq, inArray, ne } from "drizzle-orm";
import { db, schema as s } from "./db";

/**
 * Email department staff (2 Dec 2026): e.g. the Workshop Committee Co-Chair asks HODs to review their workshop (WP) data, or the
 * Scientific Committee asks them to review their scientific sessions. Recipients are the active department logins with the chosen
 * department roles, plus (optionally) the department's official email. One email per person, listing all their departments.
 */
export const DEPT_GROUPS = {
  ALL: "All active departments",
  WS_ANY: "Departments with workshop requests",
  WS_OPEN: "Departments with workshop requests awaiting the committee (submitted / under review)",
  SCI: "Departments with scientific sessions",
  PICK: "Departments I choose",
} as const;
export type DeptGroup = keyof typeof DEPT_GROUPS;
export const DEPT_ROLES = { HEAD: "Heads of Department", COORDINATOR: "Coordinators", FOCAL_PERSON: "Focal persons" } as const;
export type Topic = "WORKSHOPS" | "SCIENTIFIC" | "GENERAL";

export type DeptMailInput = { group: DeptGroup; picked: string[]; roles: string[]; official: boolean; topic: Topic; includeList: boolean };
export type Recipient = { email: string; name: string; departments: string[]; via: string };

const STATUS: Record<string, string> = { SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", APPROVED: "Approved", REJECTED: "Rejected", DRAFT: "Draft" };

/** The departments of the chosen group */
export async function groupDepartments(group: DeptGroup, picked: string[]) {
  const active = (await db.select({ name: s.departments.name }).from(s.departments).where(eq(s.departments.active, true))).map((d) => d.name);
  if (group === "PICK") return active.filter((d) => picked.includes(d));
  if (group === "ALL") return active;
  const where = group === "SCI" ? and(eq(s.sessions.proposal, true), ne(s.sessions.type, "WORKSHOP"))
    : group === "WS_OPEN" ? and(eq(s.sessions.type, "WORKSHOP"), inArray(s.sessions.status, ["SUBMITTED", "UNDER_REVIEW"]))
    : and(eq(s.sessions.type, "WORKSHOP"), ne(s.sessions.status, "REJECTED"));
  const owners = new Set((await db.select({ d: s.sessions.department }).from(s.sessions).where(where)).map((x) => x.d).filter(Boolean) as string[]);
  return active.filter((d) => owners.has(d));
}

/** People to email (deduplicated by email) */
export async function deptRecipients(i: DeptMailInput): Promise<{ departments: string[]; recipients: Recipient[] }> {
  const departments = await groupDepartments(i.group, i.picked);
  const by = new Map<string, Recipient>();
  const add = (email: string, name: string, dept: string, via: string) => {
    const k = email.trim().toLowerCase(); if (!k.includes("@") || k.endsWith(".local")) return;
    const r = by.get(k) ?? { email: k, name, departments: [], via };
    if (!r.departments.includes(dept)) r.departments.push(dept);
    by.set(k, r);
  };
  if (departments.length && i.roles.length) {
    const rows = await db.select({ email: s.users.email, name: s.users.name, dept: s.userDepartments.department, role: s.userDepartments.role })
      .from(s.userDepartments).innerJoin(s.users, eq(s.users.id, s.userDepartments.userId))
      .where(and(inArray(s.userDepartments.department, departments), inArray(s.userDepartments.role, i.roles as never[]), eq(s.users.active, true)));
    for (const r of rows) add(r.email, r.name, r.dept, DEPT_ROLES[r.role as keyof typeof DEPT_ROLES] ?? r.role);
  }
  if (departments.length && i.official) {
    for (const d of await db.select({ name: s.departments.name, email: s.departments.email }).from(s.departments).where(inArray(s.departments.name, departments)))
      if (d.email) add(d.email, d.name, d.name, "Department email");
  }
  return { departments, recipients: [...by.values()].sort((a, b) => a.departments[0].localeCompare(b.departments[0]) || a.name.localeCompare(b.name)) };
}

/** Each department's own records, listed in the email when asked (workshop requests or scientific sessions) */
export async function deptLists(topic: Topic, departments: string[]) {
  const out = new Map<string, { no: string | null; title: string; status: string }[]>();
  if (topic === "GENERAL" || !departments.length) return out;
  const rows = await db.select({ d: s.sessions.department, no: s.sessions.workshopNo, title: s.sessions.title, status: s.sessions.status, type: s.sessions.type, proposal: s.sessions.proposal })
    .from(s.sessions).where(inArray(s.sessions.department, departments));
  for (const r of rows) {
    if (topic === "WORKSHOPS" ? r.type !== "WORKSHOP" : r.type === "WORKSHOP" || !r.proposal) continue;
    const l = out.get(r.d!) ?? []; l.push({ no: r.no, title: r.title, status: STATUS[r.status] ?? r.status }); out.set(r.d!, l);
  }
  for (const l of out.values()) l.sort((a, b) => (a.no ?? a.title).localeCompare(b.no ?? b.title));
  return out;
}

export const readDeptMailInput = (f: FormData): DeptMailInput => ({
  group: (Object.keys(DEPT_GROUPS).includes(String(f.get("group"))) ? String(f.get("group")) : "ALL") as DeptGroup,
  picked: f.getAll("dept").map(String),
  roles: f.getAll("role").map(String).filter((r) => r in DEPT_ROLES),
  official: f.get("official") === "on",
  topic: (["WORKSHOPS", "SCIENTIFIC", "GENERAL"].includes(String(f.get("topic"))) ? String(f.get("topic")) : "GENERAL") as Topic,
  includeList: f.get("includeList") === "on",
});
