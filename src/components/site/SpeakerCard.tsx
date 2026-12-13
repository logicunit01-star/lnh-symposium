import Link from "next/link";
import { Building2, CalendarDays, GraduationCap, Wrench } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { cn, fmtDate, fmtTime } from "@/lib/utils";

export type SpeakerCardData = {
  id: string; title: string | null; name: string; designation: string | null; degrees: string | null; institution: string | null; country?: string | null;
  photoUrl: string | null; featured?: boolean;
  sessions: { role: string | null; session: { id: string; title: string; slug: string; type: string; startsAt: Date } }[];
};

/**
 * 14 Dec 2026 (LNH Marketing): one speaker card for the homepage and the Meet the Experts & Speakers page: picture, name,
 * designation / title, qualification, institute / working place, and the workshops / sessions with clickable titles.
 * No "Keynote" badge (14 Dec 2026: Keynote removed); "featured" only puts the speaker first on the homepage.
 */
export function SpeakerCard({ s, className }: { s: SpeakerCardData; className?: string }) {
  const ws = s.sessions.filter((x) => x.session.type === "WORKSHOP");
  const ss = s.sessions.filter((x) => x.session.type !== "WORKSHOP");
  const item = (x: SpeakerCardData["sessions"][number]) => (
    <li key={x.session.id}>
      <Link href={`/${x.session.type === "WORKSHOP" ? "workshops" : "sessions"}/${x.session.slug}`} className="font-medium text-white underline decoration-white/30 underline-offset-2 hover:text-lnh-sky hover:decoration-lnh-sky">{x.session.title}</Link>
      <span className="block text-[11px] text-slate-400">{x.role ? `${x.role} · ` : ""}{fmtDate(x.session.startsAt, { day: "numeric", month: "short" })}, {fmtTime(x.session.startsAt)}</span>
    </li>
  );
  return (
    <article className={cn("card card-hover flex h-full flex-col overflow-hidden", className)}>
      <div className="relative">
        <Avatar name={s.name} src={s.photoUrl} className="aspect-square w-full text-[30px]" />
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink-800 to-transparent" />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-lg font-bold leading-snug text-white">{[s.title, s.name].filter(Boolean).join(" ")}</h3>
        {s.designation && <p className="mt-0.5 text-sm text-lnh-sky">{s.designation}</p>}
        {s.degrees && <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-300"><GraduationCap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />{s.degrees}</p>}
        {s.institution && <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-300"><Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />{s.institution}{s.country && s.country !== "Pakistan" && !s.institution.toLowerCase().includes(s.country.toLowerCase()) ? `, ${s.country}` : ""}</p>}
        {(ss.length > 0 || ws.length > 0) && (
          <div className="mt-4 space-y-3 border-t border-white/10 pt-4 text-sm">
            {ss.length > 0 && <div><p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400"><CalendarDays className="h-3.5 w-3.5" />{ss.length > 1 ? "Sessions" : "Session"}</p><ul className="space-y-1.5">{ss.map(item)}</ul></div>}
            {ws.length > 0 && <div><p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400"><Wrench className="h-3.5 w-3.5" />{ws.length > 1 ? "Workshops" : "Workshop"}</p><ul className="space-y-1.5">{ws.map(item)}</ul></div>}
          </div>
        )}
      </div>
    </article>
  );
}
