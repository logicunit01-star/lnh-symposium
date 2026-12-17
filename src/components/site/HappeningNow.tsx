"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, MapPin } from "lucide-react";

type Item = { id: string; title: string; hall: string; start: string; end: string; href: string; label: string };
const t24 = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

/**
 * 17 Dec 2026: homepage strip, shown only while a session or workshop is running (refreshes every minute, in the visitor's
 * browser). When nothing is running but something starts within the next hour, it says what is up next.
 * 18 Dec 2026: below the red ticker, larger text, pulsing LNH-red "Live now" badge, light sweep and items sliding in.
 * Uses the website's own theme colours (follows the light / dark switch). The Now & Next screen was dropped: it links to
 * the Now & Next section on the Agenda page.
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
    <section aria-live="polite" className="relative z-10 mt-6 overflow-hidden border-y border-white/15 bg-ink-800">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-lnh-red to-lnh-sky" />
      <span aria-hidden className="now-sweep pointer-events-none absolute inset-y-0 -left-1/3 w-1/3" />
      <div className="container-x relative flex flex-wrap items-center gap-x-6 gap-y-3 py-4 sm:py-5">
        <span className="now-badge inline-flex shrink-0 items-center gap-2.5 rounded-full bg-lnh-red px-4 py-2 text-sm font-extrabold uppercase tracking-widest text-white sm:text-base">
          <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" /></span>
          {live.length ? "Live now" : "Up next"}
        </span>
        <ul className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-1">
          {show.slice(0, 3).map((i, k) => (
            <li key={i.id} className="now-item min-w-0 text-base sm:text-lg" style={{ animationDelay: `${k * 150}ms` }}>
              <Link href={i.href} className="font-bold text-white hover:text-lnh-sky hover:underline">{i.title}</Link>
              <span className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-300 sm:ml-2 sm:mt-0 sm:inline-flex sm:text-base">
                <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4 text-lnh-sky" />{i.hall}</span>
                <span className="rounded-md bg-lnh-sky/15 px-2 py-0.5 font-semibold text-lnh-sky">{live.length ? `until ${t24(i.end)}` : `starts ${t24(i.start)}`}</span>
              </span>
            </li>
          ))}
          {show.length > 3 && <li className="text-sm text-slate-300">+ {show.length - 3} more on the agenda</li>}
        </ul>
        <Link href="/agenda#now" className="btn-ghost shrink-0">Now &amp; Next on the agenda <ArrowRight className="h-4 w-4" /></Link>
      </div>
    </section>
  );
}
