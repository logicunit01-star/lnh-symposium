"use server";
import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { deptLists, deptRecipients, readDeptMailInput } from "@/lib/dept-mail";
import { emailLayout, sendEmail } from "@/lib/notify";
import { senderFor } from "@/lib/email";
import { eventDaysLabel, getEvent } from "@/lib/event";
import { staffLog } from "@/lib/staff-audit";
import { appUrl } from "@/lib/utils";

/** 2 Dec 2026: who would receive the email (shown before sending) */
export async function previewDeptMail(f: FormData) {
  await requirePerm("notify.depts");
  const { departments, recipients } = await deptRecipients(readDeptMailInput(f));
  return { departments: departments.length, recipients: recipients.map((r) => ({ name: r.name, email: r.email, departments: r.departments, via: r.via })) };
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const LINK = { WORKSHOPS: ["/admin/workshops", "Open Workshop Programme"], SCIENTIFIC: ["/admin/dept/sessions", "Open Session Agenda"], GENERAL: ["/admin", "Open the portal"] } as const;
const join = (l: string[]) => (l.length < 2 ? l[0] ?? "" : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);

/** 2 Dec 2026: email department staff (HODs, coordinators, focal persons); queued and sent in steps like participant messages */
export async function sendDeptMail(f: FormData): Promise<{ error?: string } | void> {
  const me = await requirePerm("notify.depts");
  const i = readDeptMailInput(f);
  const subject = String(f.get("subject") ?? "").trim(), body = String(f.get("body") ?? "").trim();
  if (!subject || subject.length > 150) return { error: "Enter the email subject (at most 150 characters)." };
  if (!body || body.length > 5000) return { error: "Enter the message (at most 5,000 characters)." };
  if (!i.roles.length && !i.official) return { error: "Choose who receives it: Heads, coordinators, focal persons and/or the department email." };
  if (f.get("confirm") !== "on") return { error: "Tick the box to confirm the recipients and the text." };
  const { departments, recipients } = await deptRecipients(i);
  if (!recipients.length) return { error: "Nobody to send to: no active department logins (or department emails) match your choice." };
  const lists = i.includeList ? await deptLists(i.topic, departments) : new Map();
  const ev = await getEvent(), brand = { name: ev.name, dates: eventDaysLabel(ev), theme: ev.theme || "Shaping the New Era of Healthcare" }; // 8 Dec 2026: from Event settings
  const snd = await senderFor("BROADCAST");
  const [path, cta] = LINK[i.topic], link = `${appUrl()}${path}`;
  const batch = `DEPTMAIL-${Date.now().toString(36).toUpperCase()}`;
  for (const r of recipients) {
    const vars: Record<string, string> = { name: r.name, department: join(r.departments), sender: me.name, link };
    const fill = (t: string) => t.replace(/\{\{\s*(name|department|sender|link)\s*\}\}/g, (_, k: string) => vars[k]);
    const paras = esc(fill(body)).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
    const list = r.departments.map((d) => {
      const l = lists.get(d); if (!l?.length) return "";
      return `<p style="margin:18px 0 6px;font-weight:600">${esc(d)}: ${i.topic === "WORKSHOPS" ? "workshop requests" : "scientific sessions"}</p><table cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:14px;width:100%">${
        l.map((x: { no: string | null; title: string; status: string }) => `<tr style="border-bottom:1px solid #e2e8f0"><td style="white-space:nowrap;color:#475569">${esc(x.no ?? "")}</td><td>${esc(x.title)}</td><td style="white-space:nowrap;color:#475569">${esc(x.status)}</td></tr>`).join("")}</table>`;
    }).join("");
    await sendEmail(r.email, fill(subject), emailLayout(esc(fill(subject)), paras + list, { label: cta, href: link }, brand), [], {
      from: snd.from, fromName: snd.fromName, accountId: snd.accountId, cc: null, replyTo: me.email, fallbackReplyTo: snd.fallbackReplyTo, templateKey: "DEPT_MESSAGE", ref: batch, defer: true,
    });
  }
  await staffLog(me, { label: `Email to ${recipients.length} department staff (${departments.length} departments)` }, "Department email sent", `${batch}: “${subject}”`);
  redirect(`/admin/notify-departments?batch=${batch}&sent=${recipients.length}`);
}
