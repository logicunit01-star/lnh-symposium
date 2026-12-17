"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Radio } from "lucide-react";

type Item = { id: string; title: string; hall: string; start: string; end: string; href: string; label: string };
const t24 = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

/**
 * 17 Dec 2026: homepage strip, shown only while a session or workshop is running (refreshes every minute, in the visitor's
 * browser). When nothing is running but something starts within the next hour, it says what is up next.
 */
export function HappeningNow({ items }: { items: Item[] }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  if (now == null) return null;
  const live = items.filter((i) => +new Date(i.start) <= now && now < +new Date(i.end));
  const next = live.length ? [] : items.filter((i) => +new Date(i.start) > now && +new Date(i.start) - now <= 60 * 60_000).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);
  const show = live.length ? live : next;
  if (!show.length) return null;
  return (
    <section aria-live="polite" className="relative z-10 border-y border-emerald-400/30 bg-emerald-500/10">
      <div className="container-x flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
        <span className="flex shrink-0 items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-300"><Radio className="h-4 w-4 animate-pulse" />{live.length ? "Happening now" : "Up next"}</span>
        <ul className="flex min-w-0 flex-1 flex-wrap gap-x-5 gap-y-1 text-sm">
          {show.slice(0, 3).map((i) => (
            <li key={i.id} className="min-w-0"><Link href={i.href} className="font-semibold text-white hover:text-lnh-sky hover:underline">{i.title}</Link>
              <span className="text-slate-300"> · {i.hall} · {live.length ? `until ${t24(i.end)}` : `starts ${t24(i.start)}`}</span></li>
          ))}
          {show.length > 3 && <li className="text-slate-300">+ {show.length - 3} more</li>}
        </ul>
        <span className="flex shrink-0 gap-4 text-sm"><Link href="/now" className="font-semibold text-lnh-sky hover:underline">Now &amp; Next</Link><Link href="/agenda" className="inline-flex items-center gap-1 font-semibold text-lnh-sky hover:underline">Agenda <ArrowRight className="h-4 w-4" /></Link></span>
      </div>
    </section>
  );
}
