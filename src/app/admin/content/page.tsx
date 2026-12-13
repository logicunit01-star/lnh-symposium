import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { PageTitle } from "@/components/admin/ui";
import { Avatar } from "@/components/ui/Avatar";
import { saveSpeaker, deleteSpeaker, saveMember, deleteMember } from "../actions";
import type { Speaker } from "@/lib/db/schema";

type Opt = { id: string; title: string; type: string; day: number; no: string | null; status: string; dept: string | null };
const pend = (o: Opt) => (o.status === "APPROVED" ? "" : " (not yet approved)");
function SpeakerFields({ x, opts = [], linked = [] }: { x?: Speaker; opts?: Opt[]; linked?: string[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <div><label className="a-label">Title</label><input name="title" defaultValue={x?.title ?? "Dr."} className="a-input" /></div>
      <div className="sm:col-span-3"><label className="a-label">Name *</label><input name="name" required defaultValue={x?.name} className="a-input" /></div>
      <div className="sm:col-span-2"><label className="a-label">Designation</label><input name="designation" defaultValue={x?.designation ?? ""} className="a-input" /></div>
      <div className="sm:col-span-2"><label className="a-label">Qualification</label><input name="degrees" defaultValue={x?.degrees ?? ""} placeholder="e.g. MBBS, FCPS, FRCS" className="a-input" /></div>
      <div className="sm:col-span-2"><label className="a-label">Institution / working place</label><input name="institution" defaultValue={x?.institution ?? ""} className="a-input" /></div>
      <div><label className="a-label">Country</label><input name="country" defaultValue={x?.country ?? "Pakistan"} className="a-input" /></div>
      <div className="sm:col-span-3"><label className="a-label">Topic</label><input name="topic" defaultValue={x?.topic ?? ""} className="a-input" /></div>
      <div className="sm:col-span-4"><label className="a-label">Bio</label><textarea name="bio" rows={3} defaultValue={x?.bio ?? ""} className="a-input" /></div>
      <div className="sm:col-span-2">
        <label className="a-label">Photo (upload)</label>
        <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="a-input" />
        <p className="mt-1 text-xs text-slate-500">JPG, PNG or WebP, up to 5 MB. Saved in the portal and resized automatically, so it always shows.</p>
        {x?.photoUrl?.startsWith("/api/speakers/") && <label className="mt-1 flex items-center gap-2 text-xs text-rose-700"><input type="checkbox" name="removePhoto" /> Remove the uploaded photo</label>}
      </div>
      <div className="sm:col-span-2"><label className="a-label">or Photo URL</label><input name="photoUrl" defaultValue={x?.photoUrl ?? ""} placeholder="https://… (only if no photo is uploaded)" className="a-input" />
        {x?.photoUrl?.startsWith("/api/speakers/") && <p className="mt-1 text-xs text-emerald-700">Uploaded photo in use. Typing a different web address here replaces it.</p>}</div>
      <div className="sm:col-span-2"><label className="a-label">LinkedIn URL</label><input name="linkedin" defaultValue={x?.linkedin ?? ""} className="a-input" /></div>
      <div className="sm:col-span-4">
        <label className="a-label">Sessions / workshops on the speaker card</label>
        <select name="sessionIds" multiple size={6} defaultValue={linked} className="a-input">
          <optgroup label="Workshops">{opts.filter((o) => o.type === "WORKSHOP").map((o) => <option key={o.id} value={o.id}>{o.no ? `${o.no} · ` : ""}{o.title}{pend(o)}</option>)}</optgroup>
          <optgroup label="Scientific sessions">{opts.filter((o) => o.type !== "WORKSHOP").map((o) => <option key={o.id} value={o.id}>{o.day ? `Day ${o.day} · ` : ""}{o.dept && o.dept !== o.title ? `${o.dept}: ` : ""}{o.title}{pend(o)}</option>)}</optgroup>
        </select>
        <p className="mt-1 text-xs text-slate-500">Hold Ctrl (Cmd on Mac) to choose more than one. Sessions and workshops not yet approved can be linked now; they appear on the speaker card once approved (department sessions: once the programme is released).</p>
      </div>
      <div><label className="a-label">Order</label><input name="order" type="number" defaultValue={x?.order ?? 0} className="a-input" /></div>
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="featured" defaultChecked={x?.featured} /> Featured on homepage</label>
    </div>
  );
}

export default async function Content({ searchParams }: { searchParams: { saved?: string; err?: string } }) {
  await requirePerm("content");
  const [speakers, members, opts, links] = await Promise.all([
    db.select().from(s.speakers).orderBy(asc(s.speakers.order), asc(s.speakers.name)),
    db.select().from(s.committee).orderBy(asc(s.committee.order)),
    // 14 Dec 2026: approved sessions and workshops a speaker can be linked to (shown on the speaker card)
    db.select({ id: s.sessions.id, title: s.sessions.title, type: s.sessions.type, day: s.sessions.day, no: s.sessions.workshopNo, status: s.sessions.status, dept: s.sessions.department }).from(s.sessions)
      .where(and(ne(s.sessions.status, "REJECTED"), ne(s.sessions.type, "BREAK"), sql`${s.sessions.coChairDecision} is distinct from 'CANCEL'`)).orderBy(asc(s.sessions.day), asc(s.sessions.startsAt)),
    db.select({ speakerId: s.sessionSpeakers.speakerId, sessionId: s.sessionSpeakers.sessionId }).from(s.sessionSpeakers),
  ]);
  const linkedOf = (id: string) => links.filter((l) => l.speakerId === id).map((l) => l.sessionId);
  return (
    <>
      <PageTitle title="Speakers & committee" sub="Changes appear on the website immediately. Upload each speaker\u2019s photo in their form; it is saved in the portal." />
      {searchParams.saved === "speaker" && <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Speaker saved.</p>}
      {searchParams.err?.startsWith("photo-") && <p className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">The photo was not saved: {searchParams.err === "photo-type" ? "please use a JPG, PNG or WebP picture." : searchParams.err === "photo-size" ? "the picture is larger than 5 MB." : "the file could not be read as a picture."} Nothing was changed.</p>}
      <section className="mb-10">
        <h2 className="mb-3 font-display text-lg font-bold">Speakers ({speakers.length})</h2>
        <details className="a-card mb-3 p-4"><summary className="cursor-pointer text-sm font-semibold text-lnh-blue">+ Add speaker</summary>
          <form action={saveSpeaker.bind(null, null)} className="mt-4 space-y-3"><SpeakerFields opts={opts} /><button className="a-btn-primary">Add speaker</button></form>
        </details>
        <div className="space-y-2">{speakers.map((x) => (
          <details key={x.id} id={`sp-${x.id}`} className="a-card group scroll-mt-24 p-4">
            <summary className="flex cursor-pointer list-none items-center gap-3">
              <Avatar name={x.name} src={x.photoUrl} className="h-10 w-10 rounded-full text-[7px]" />
              <div className="flex-1"><p className="font-semibold">{x.title} {x.name} {x.featured && <span className="badge ml-1 bg-rose-100 text-rose-700">Featured</span>}</p><p className="text-xs text-slate-500">{x.designation} · {x.institution}</p></div>
              <span className="text-xs text-lnh-blue group-open:hidden">Edit</span>
            </summary>
            <form action={saveSpeaker.bind(null, x.id)} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              <SpeakerFields x={x} opts={opts} linked={linkedOf(x.id)} />
              <div className="flex justify-between"><button className="a-btn-primary">Save</button><button formAction={deleteSpeaker.bind(null, x.id)} className="a-btn-ghost text-rose-600">Delete</button></div>
            </form>
          </details>
        ))}</div>
      </section>
      <section>
        <h2 className="mb-3 font-display text-lg font-bold">Organizing committee ({members.length})</h2>
        <div className="a-card overflow-x-auto">
          <table className="a-table">
            <thead><tr><th>Order</th><th>Group</th><th>Role</th><th>Name</th><th>Designation</th><th>Department</th><th>Photo URL</th><th /></tr></thead>
            <tbody>
              {[...members, null].map((m) => {
                const id = m ? m.id : "new";
                return (
                  <tr key={id}>
                    <td><input form={`m_${id}`} name="order" type="number" defaultValue={m?.order ?? members.length} className="a-input w-16" /></td>
                    <td><input form={`m_${id}`} name="group" defaultValue={m?.group ?? "Organizing Committee"} className="a-input" /></td>
                    <td><input form={`m_${id}`} name="role" required defaultValue={m?.role ?? ""} placeholder="Member" className="a-input" /></td>
                    <td><input form={`m_${id}`} name="name" required defaultValue={m?.name ?? ""} placeholder={m ? "" : "New member…"} className="a-input" /></td>
                    <td><input form={`m_${id}`} name="designation" defaultValue={m?.designation ?? ""} className="a-input" /></td>
                    <td><input form={`m_${id}`} name="department" defaultValue={m?.department ?? ""} className="a-input" /></td>
                    <td><input form={`m_${id}`} name="photoUrl" defaultValue={m?.photoUrl ?? ""} className="a-input" /></td>
                    <td className="whitespace-nowrap">
                      <form id={`m_${id}`} action={saveMember.bind(null, m?.id ?? null)} className="inline"><button className="a-btn-primary py-1.5 text-xs">{m ? "Save" : "Add"}</button></form>
                      {m && <form action={deleteMember.bind(null, m.id)} className="ml-1 inline"><button className="a-btn-ghost py-1.5 text-xs text-rose-600">✕</button></form>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
