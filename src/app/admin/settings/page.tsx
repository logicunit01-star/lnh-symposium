import { templateFiles } from "@/lib/programme";
import { appUrl } from "@/lib/utils";
import { asc } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { getEvent } from "@/lib/event";
import { PageTitle } from "@/components/admin/ui";
import { PendingButton, SettingsForm } from "@/components/admin/SettingsForm";
import { TZ } from "@/lib/utils";
import { saveSettings, saveFee, resetDemoContent } from "../actions";
import { DEFAULT_QC_GUIDELINES, SESSION_FORMATS } from "@/lib/scientific";
import { GALLERY_DEFAULT, HOME_TEXT, TICKER_DEFAULT, type HomeTextKey } from "@/lib/event";

const dt = (d: Date | null) => {
  if (!d) return "";
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour").replace("24", "00")}:${g("minute")}`;
};

export default async function Settings({ searchParams }: { searchParams: { reset?: string } }) {
  const tplFiles = await templateFiles();
  const u = await requirePerm("settings");
  const ev = await getEvent();
  const fees = await db.select().from(s.feeCategory).orderBy(asc(s.feeCategory.order));
  const F = ({ n, l, t = "text", v, span }: { n: string; l: string; t?: string; v?: any; span?: boolean }) => (
    <div className={span ? "sm:col-span-2" : ""}><label className="a-label">{l}</label><input name={n} type={t} defaultValue={v ?? ""} className="a-input" /></div>
  );
  return (
    <>
      <PageTitle title="Event settings" sub="All dates/times are Pakistan time (PKT)." />
      {searchParams.reset && <p className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Demo content has been reset: new programme, workshops and speakers loaded; registrations cleared.</p>}
      <SettingsForm action={saveSettings} className="a-card grid gap-4 p-6 sm:grid-cols-2">
        <F n="edition" l="Edition" v={ev.edition} /><F n="name" l="Event name" v={ev.name} />
        <F n="theme" l="Event title / theme" v={ev.theme} span /><F n="mainTheme" l="Main theme" v={ev.mainTheme} span /><F n="tagline" l="Tagline" v={ev.tagline} span />
        <F n="eventDays" l="Symposium days (YYYY-MM-DD, comma separated)" v={ev.eventDays.join(", ")} span />
        <F n="regPrefix" l="Registration number prefix (e.g. SYM → SYM-2027-00001)" v={ev.regPrefix} /><F n="processingFeePct" l="Tax & processing fee (%)" t="number" v={ev.processingFeePct} />
        <F n="startDate" l="Starts" t="datetime-local" v={dt(ev.startDate)} /><F n="endDate" l="Ends" t="datetime-local" v={dt(ev.endDate)} />
        <F n="venue" l="Venue" v={ev.venue} span />
        <F n="virtualLink" l="Virtual platform link" v={ev.virtualLink} /><F n="heroVideoUrl" l="Hero background video URL (.mp4)" v={ev.heroVideoUrl} />
        <F n="earlyBirdUntil" l="Early-bird ends" t="datetime-local" v={dt(ev.earlyBirdUntil)} />
        <F n="banquetFee" l="Additional banquet pass fee (PKR)" t="number" v={ev.banquetFee} /><F n="banquetMax" l="Banquet passes allowed per registration" t="number" v={ev.banquetMax} />
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="registrationOpen" defaultChecked={ev.registrationOpen} /> Registration open</label>
        <F n="abstractOpen" l="Abstract submission opens" t="datetime-local" v={dt(ev.abstractOpen)} /><F n="abstractDeadline" l="Abstract deadline" t="datetime-local" v={dt(ev.abstractDeadline)} />
        <F n="abstractWordLimit" l="Abstract word limit" t="number" v={ev.abstractWordLimit} /><div />
        <p className="sm:col-span-2 mt-2 border-t border-slate-200 pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">Pre-symposium workshops</p>
        <F n="workshopStart" l="Workshop submissions open (departments)" t="datetime-local" v={dt(ev.workshopStart)} /><F n="workshopEnd" l="Workshop submissions close (departments)" t="datetime-local" v={dt(ev.workshopEnd)} />
        <p className="-mt-2 text-xs text-slate-500 sm:col-span-2">Only HODs and coordinators are bound by these times: outside them they cannot submit a new workshop or move one to another date (they can still edit details). A workshop can be on any date from today. The Workshop Committee (Chair / Co-Chair), Admin and Super Admin can always add and reschedule.</p>
        <div className="sm:col-span-2"><label className="a-label">Theme weeks (one per line: YYYY-MM-DD start, label)</label><textarea name="themeWeeks" rows={5} defaultValue={ev.themeWeeks.map((w) => `${w.from}, ${w.label}`).join("\n")} className="a-input font-mono text-xs" /></div>
        <F n="seatTarget" l="Seat target (committee dashboard)" t="number" v={ev.seatTarget} /><F n="usdRate" l="PKR per USD (revenue dashboard)" t="number" v={ev.usdRate} />
        <F n="seatHoldHours" l="Unpaid workshop seat hold, hours (then cancelled and seats released; 0 = never)" t="number" v={ev.seatHoldHours} />
        <p className="sm:col-span-2 mt-2 border-t border-slate-200 pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">Scientific programme</p>
        <div className="sm:col-span-2"><label className="a-label">Session slots (one per line: YYYY-MM-DD HH:MM-HH:MM; add "optional", or "plenary" / "debate" for the committee's fixed sessions)</label><textarea name="sessionSlots" rows={11} defaultValue={ev.sessionSlots.map((s) => `${s.day} ${s.start}-${s.end}${s.optional ? " optional" : ""}${s.special ? ` ${s.special.toLowerCase()}` : ""}`).join("\n")} className="a-input font-mono text-xs" /></div>
        <F n="abstractP1Open" l="Abstract review Phase 1 opens (HODs)" t="datetime-local" v={dt(ev.abstractP1Open)} /><F n="abstractP1Close" l="Phase 1 closes" t="datetime-local" v={dt(ev.abstractP1Close)} />
        <F n="abstractP2Open" l="Phase 2 opens (reassigned abstracts)" t="datetime-local" v={dt(ev.abstractP2Open)} /><F n="abstractP2Close" l="Phase 2 closes" t="datetime-local" v={dt(ev.abstractP2Close)} />
        <F n="sciLockAt" l="Department agenda deadline (locked after this; Scientific Committee edits only)" t="datetime-local" v={dt(ev.sciLockAt)} /><div />
        <p className="sm:col-span-2 mt-2 text-xs text-slate-500">Dates quoted in the abstract acceptance emails (14 Nov 2026). Leave a date empty to drop that line from the email.</p>
        <F n="abstractConfirmBy" l="Presenters confirm participation by" t="datetime-local" v={dt(ev.abstractConfirmBy)} /><F n="scheduleUpdateBy" l="Final schedule shared by" t="datetime-local" v={dt(ev.scheduleUpdateBy)} />
        <F n="presenterRegBy" l="Presenter registration deadline" t="datetime-local" v={dt(ev.presenterRegBy)} /><F n="scEmail" l="Scientific Committee email (in the abstract emails; empty = contact email)" v={ev.scEmail} />
        <div className="sm:col-span-2"><label className="a-label">Abstract quality-check guidelines shown to HODs (one per line)</label><textarea name="qcGuidelines" rows={6} defaultValue={ev.qcGuidelines ?? DEFAULT_QC_GUIDELINES} className="a-input text-xs" /></div>
        <p className="sm:col-span-2 mt-2 border-t border-slate-200 pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">Automated emails</p>
        <F n="emailFrom" l="Scientific Committee emails: sender name, e.g. Scientific Committee, 9th LNH Symposium (the address comes from the mailbox in Email settings)" v={ev.emailFrom} /><F n="emailCc" l="CC on Scientific Committee emails (comma separated; each notification can override it in Automated emails)" v={ev.emailCc} />
        {Object.entries(SESSION_FORMATS).map(([k, label]) => (
          <div key={k} className="sm:col-span-2"><label className="a-label">Agenda template: {label}</label><textarea name={`tpl_${k}`} rows={3} defaultValue={ev.agendaTemplates?.[k] ?? ""} className="a-input font-mono text-xs" />
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <input type="file" name={`tplfile_${k}`} accept=".doc,.docx,.pdf,.xls,.xlsx,.ppt,.pptx" className="text-xs file:mr-2 file:rounded-md file:border-0 file:bg-slate-100 file:px-2.5 file:py-1.5 file:text-xs file:font-semibold" aria-label={`Upload template file for ${label}`} />
              {tplFiles[k] ? <><a href={`/api/agenda-templates/${k}`} className="font-semibold text-lnh-blue hover:underline">{tplFiles[k]}</a><label className="flex items-center gap-1"><input type="checkbox" name={`tplfile_del_${k}`} />remove</label></> : <span>No file uploaded (Word, PDF, Excel or PowerPoint, up to 5 MB)</span>}
            </div></div>
        ))}
        <F n="contactEmail" l="Contact email" v={ev.contactEmail} /><F n="contactPhone" l="Contact phone" v={ev.contactPhone} />
        <F n="facebook" l="Facebook" v={ev.facebook} /><F n="instagram" l="Instagram" v={ev.instagram} />
        <F n="linkedin" l="LinkedIn" v={ev.linkedin} /><F n="youtube" l="YouTube" v={ev.youtube} /><F n="x" l="X (formerly Twitter)" v={ev.x} /><F n="whatsapp" l="WhatsApp (link)" v={ev.whatsapp} />
        <div className="sm:col-span-2 rounded-xl border border-slate-200 p-4">
          <F n="guestCode" l="Guest and volunteer forms: access code (letters and numbers, at least 8; change it to stop old links working)" v={ev.guestCode} />
          {ev.guestCode && <p className="mt-2 break-all text-xs text-slate-600">Invitation links to share: <b>{appUrl()}/register/guest?code={ev.guestCode}</b> · <b>{appUrl()}/register/volunteer?code={ev.guestCode}</b></p>}
        </div>
        <div className="sm:col-span-2"><label className="a-label">Homepage teaser / promo videos (YouTube URLs, one per line; the first is the main video)</label><textarea name="videos" rows={3} defaultValue={ev.videos.join("\n")} className="a-input" /></div>
        <p className="sm:col-span-2 mt-2 border-t border-slate-200 pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">Home page headings and day themes (leave a field empty for the wording shown in grey)</p>
        {([["day1", "Day 1 theme (At a glance day card, agenda)"], ["day1Short", "Day 1 short label (hero pill)"], ["day2", "Day 2 theme (At a glance day card, agenda)"], ["day2Short", "Day 2 short label (hero pill)"], ["day3", "Day 3 theme (At a glance day card, agenda)"], ["day3Short", "Day 3 short label (hero pill)"],
          ["frontier1", "Themes section (One theme. Three frontiers.): name 1"], ["frontier2", "Themes section: name 2"], ["frontier3", "Themes section: name 3"],
          ["frontiersEyebrow", "Themes section: small line above"], ["frontiersTitle", "Themes section: heading"], ["frontiersHighlight", "Themes section: highlighted part of the heading"], ["glanceEyebrow", "Programme section: small line above"],
          ["glanceTitle", "Programme section: heading"], ["glanceHighlight", "Programme section: highlighted part"]] as [HomeTextKey, string][]).map(([k, l]) => (
          <div key={k}><label className="a-label">{l}</label><input name={`ht_${k}`} defaultValue={ev.homeText?.[k] ?? ""} placeholder={HOME_TEXT[k]} maxLength={300} className="a-input" /></div>
        ))}
        <div className="sm:col-span-2"><label className="a-label">Themes section: text under the heading</label><textarea name="ht_frontiersSub" rows={2} defaultValue={ev.homeText?.frontiersSub ?? ""} placeholder={HOME_TEXT.frontiersSub} maxLength={300} className="a-input" /></div>
        {/* 14 Dec 2026 (LNH): Abstracts page guidelines */}
        <p className="sm:col-span-2 mt-2 border-t border-slate-200 pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">Abstracts page: guidelines (one point per line; &quot;Label: text&quot; shows the label in bold; empty a box for the built-in wording)</p>
        <div><label className="a-label">Abstract guidelines: heading</label><input name="ht_abstractGuidelinesTitle" defaultValue={ev.homeText?.abstractGuidelinesTitle ?? ""} placeholder={HOME_TEXT.abstractGuidelinesTitle} maxLength={300} className="a-input" /></div>
        <div><label className="a-label">Poster guidelines: heading</label><input name="ht_posterGuidelinesTitle" defaultValue={ev.homeText?.posterGuidelinesTitle ?? ""} placeholder={HOME_TEXT.posterGuidelinesTitle} maxLength={300} className="a-input" /></div>
        <div className="sm:col-span-2"><label className="a-label">Abstract guidelines: points</label><textarea name="ht_abstractGuidelines" rows={7} defaultValue={ev.homeText?.abstractGuidelines || HOME_TEXT.abstractGuidelines} maxLength={3000} className="a-input" /></div>
        <div className="sm:col-span-2"><label className="a-label">Poster guidelines: text above the points</label><textarea name="ht_posterGuidelinesIntro" rows={2} defaultValue={ev.homeText?.posterGuidelinesIntro || HOME_TEXT.posterGuidelinesIntro} maxLength={3000} className="a-input" /></div>
        <div className="sm:col-span-2"><label className="a-label">Poster guidelines: points</label><textarea name="ht_posterGuidelines" rows={8} defaultValue={ev.homeText?.posterGuidelines || HOME_TEXT.posterGuidelines} maxLength={3000} className="a-input" /></div>
        <div className="sm:col-span-2"><label className="a-label">Poster guidelines: text below the points</label><textarea name="ht_posterGuidelinesOutro" rows={2} defaultValue={ev.homeText?.posterGuidelinesOutro || HOME_TEXT.posterGuidelinesOutro} maxLength={3000} className="a-input" /></div>
        <div className="sm:col-span-2"><label className="a-label">Homepage ticker (one message per line)</label><textarea name="tickerItems" rows={4} defaultValue={(ev.tickerItems.length ? ev.tickerItems : TICKER_DEFAULT).join("\n")} className="a-input" /></div>
        <F n="galleryUrl" l="Previous symposium gallery link" v={ev.galleryUrl ?? GALLERY_DEFAULT} /><F n="galleryThumbUrl" l="Gallery thumbnail image URL (leave empty for the built-in 8th symposium photo)" v={ev.galleryThumbUrl} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="agendaLive" defaultChecked={ev.agendaLive} /> Agenda is live (the Agenda page, the day cards on the homepage and "View Agenda" in the hero; otherwise "coming soon")</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="workshopsLive" defaultChecked={ev.workshopsLive} /> Pre-symposium workshops are live (the Workshops pages and workshop tickets; otherwise "coming soon")</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="certificatesLive" defaultChecked={ev.certificatesLive} /> E-certificates are available (the E-certificates page; otherwise "coming soon")</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="speakersLive" defaultChecked={ev.speakersLive} /> Speakers are live (shows "Explore Speakers" and the speakers section on the homepage)</label>
      </SettingsForm>
      {process.env.ALLOW_DEMO_RESET === "1" && u.role === "SUPER_ADMIN" && <form action={resetDemoContent} className="a-card mt-6 flex flex-wrap items-center justify-between gap-3 border-rose-200 p-5">
        <div><p className="font-semibold text-slate-800">Reset demo content</p><p className="text-sm text-slate-500">Loads the 2027 demo programme (AI · Robotics · Digitization days and pre-conference workshops) and event dates. Deletes all registrations, accounts, programme, speakers and committee. Super Admin only.</p></div>
        <button className="a-btn-red">Reset demo content</button>
      </form>}
      <h2 className="mb-1 mt-10 font-display text-lg font-bold">Registration fee tiers (PKR)</h2>
      <p className="mb-3 text-sm text-slate-500">Registration Forms 2027: participants choose their designation; the tier gives the early-bird or regular fee. Guest and volunteer categories stay inactive (they are free and approved separately).</p>
      <div className="a-card overflow-x-auto">
        <table className="a-table">
          <thead><tr><th>Order</th><th>Code</th><th>Label</th><th>Designations (comma separated)</th><th>Early-bird</th><th>Regular</th><th>Note</th><th>Active</th><th /></tr></thead>
          <tbody>{[...fees, null].map((f) => {
            const id = f ? `f_${f.id}` : "f_new";
            return (
              <tr key={id}>
                <td><input form={id} name="order" type="number" defaultValue={f?.order ?? fees.length + 1} className="a-input w-16" /></td>
                <td><input form={id} name="code" required defaultValue={f?.code ?? ""} className="a-input w-24" /></td>
                <td><input form={id} name="label" required defaultValue={f?.label ?? ""} placeholder={f ? "" : "New category…"} className="a-input" /></td>
                <td><textarea form={id} name="designations" rows={2} defaultValue={(f?.designations ?? []).join(", ")} className="a-input min-w-[220px] text-xs" /></td>
                <td><input form={id} name="earlyFee" type="number" defaultValue={f?.earlyFee ?? ""} className="a-input w-24" /></td>
                <td><input form={id} name="fee" type="number" defaultValue={f?.fee ?? ""} className="a-input w-24" /></td>

                <td><input form={id} name="note" defaultValue={f?.note ?? ""} className="a-input" /></td>
                <td><input form={id} name="active" type="checkbox" defaultChecked={f?.active ?? true} /></td>
                <td><form id={id} action={saveFee.bind(null, f?.id ?? null)}><PendingButton className="a-btn-primary py-1.5 text-xs">{f ? "Save" : "Add"}</PendingButton></form></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </>
  );
}
