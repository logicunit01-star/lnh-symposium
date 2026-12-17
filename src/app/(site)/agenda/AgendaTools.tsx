"use client";
import { useEffect, useState } from "react";
import { Clock, Download, MapPin, Radio, Star } from "lucide-react";
import { cn } from "@/lib/utils";

/* D6 (LNH answers 13 Nov 2026): selected features from the ISC dashboard — My itinerary, Happening now, CSV export.
 * The itinerary is kept in this browser only (no sign-in needed). CME filter is hidden until the CME process is confirmed. */
export type AgendaItem = { id: string; title: string; type: string; hall: string | null; start: string; end: string; day: number; href: string; people?: string };
const KEY = "lnh-itinerary";
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const write = (ids: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* storage blocked */ } window.dispatchEvent(new Event("itinerary")); };
function useSaved() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { const f = () => setIds(read()); f(); window.addEventListener("itinerary", f); window.addEventListener("storage", f); return () => { window.removeEventListener("itinerary", f); window.removeEventListener("storage", f); }; }, []);
  return ids;
}
const pkTime = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Karachi" });
const pkDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
const csvCell = (v: string) => { const s = /^[=+\-@]/.test(v) ? `'${v}` : v; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function AgendaTools({ items, csvHref }: { items: AgendaItem[]; csvHref: string }) {
  const saved = useSaved();
  const [only, setOnly] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  useEffect(() => { document.documentElement.toggleAttribute("data-itin-only", only); return () => document.documentElement.removeAttribute("data-itin-only"); }, [only]);
  const live = now ? items.filter((i) => +new Date(i.start) <= now && now < +new Date(i.end)).sort((a, b) => a.end.localeCompare(b.end)) : [];
  // 18 Dec 2026: Now & Next on the agenda page (replaces the separate /now screen): what starts later today (PKT), soonest first
  const pkDay = (t: number | string) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
  const next = now ? items.filter((i) => +new Date(i.start) > now && pkDay(i.start) === pkDay(now)).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 4) : [];
  const mine = items.filter((i) => saved.includes(i.id)).sort((a, b) => a.start.localeCompare(b.start));
  const downloadMine = () => {
    const rows = [["Date", "Start", "End", "Session", "Type", "Hall"], ...mine.map((i) => [pkDate(i.start), pkTime(i.start), pkTime(i.end), i.title, i.type, i.hall ?? ""])];
    const blob = new Blob(["﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "my-lnh-itinerary.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  return (
    <div className="mb-8 space-y-4">
      {(live.length > 0 || next.length > 0) && (
        <section id="now" aria-live="polite" aria-label="Now and next" className="hud scroll-mt-28 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="h-display text-2xl text-white sm:text-3xl">Now &amp; <span className="text-grad">Next</span></h2>
            {live.length > 0 && <span className="now-badge inline-flex items-center gap-2 rounded-full bg-lnh-red px-3 py-1 text-xs font-extrabold uppercase tracking-widest text-white"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" /><span className="relative inline-flex h-2 w-2 rounded-full bg-white" /></span>Live</span>}
            <span className="mono ml-auto inline-flex items-center gap-1.5 text-sm text-slate-300"><Clock className="h-4 w-4 text-lnh-sky" />{now ? pkTime(new Date(now).toISOString()) : ""} PKT</span>
          </div>
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            <div>
              <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-lnh-red"><Radio className="h-4 w-4 animate-pulse" />Happening now</p>
              {live.length ? (
                <ul className="space-y-3">{live.map((i, k) => {
                  const pct = Math.min(100, Math.max(0, ((now! - +new Date(i.start)) / (+new Date(i.end) - +new Date(i.start))) * 100));
                  const left = Math.max(0, Math.round((+new Date(i.end) - now!) / 60_000));
                  return (
                    <li key={i.id} className="now-item" style={{ animationDelay: `${k * 120}ms` }}>
                      <a href={i.href} className="block rounded-xl border border-white/15 bg-white/5 px-4 py-3 transition hover:border-lnh-sky">
                        <span className="text-xs font-semibold uppercase tracking-wider text-lnh-sky">{i.type}</span>
                        <span className="mt-0.5 block text-base font-bold text-white sm:text-lg">{i.title}</span>
                        {i.people && <span className="block text-sm text-slate-300">{i.people}</span>}
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300"><span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4 text-lnh-sky" />{i.hall}</span><span>{pkTime(i.start)} – {pkTime(i.end)}</span><span className="font-semibold text-white">{left >= 60 ? `${Math.floor(left / 60)} h ${left % 60} min left` : `${left} min left`}</span></span>
                        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-gradient-to-r from-lnh-red to-lnh-sky" style={{ width: `${pct}%` }} /></span>
                      </a>
                    </li>
                  );
                })}</ul>
              ) : <p className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-slate-300">Nothing is running right now.</p>}
            </div>
            <div>
              <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-lnh-sky"><Clock className="h-4 w-4" />Up next today</p>
              {next.length ? (
                <ul className="space-y-3">{next.map((i, k) => (
                  <li key={i.id} className="now-item" style={{ animationDelay: `${(live.length + k) * 120}ms` }}>
                    <a href={i.href} className="flex gap-4 rounded-xl border border-white/15 px-4 py-3 transition hover:border-lnh-sky">
                      <span className="mono shrink-0 text-lg font-bold text-lnh-sky">{pkTime(i.start)}</span>
                      <span className="min-w-0"><span className="block font-semibold text-white">{i.title}</span>
                        <span className="block text-sm text-slate-300">{i.type} · {i.hall}{i.people ? ` · ${i.people}` : ""}</span></span>
                    </a>
                  </li>
                ))}</ul>
              ) : <p className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-slate-300">Nothing else on the programme today.</p>}
            </div>
          </div>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOnly((x) => !x)} aria-pressed={only} className={cn("inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 text-sm", only ? "border-lnh-gold bg-lnh-gold/15 font-semibold text-white" : "border-white/15 text-slate-300 hover:border-white/40")}>
          <Star className={cn("h-4 w-4", only && "fill-current text-lnh-gold")} />My itinerary ({mine.length})</button>
        {only && mine.length > 0 && <button type="button" onClick={downloadMine} className="btn-ghost btn-sm"><Download className="h-4 w-4" />My itinerary (CSV)</button>}
        <a href={csvHref} className="btn-ghost btn-sm"><Download className="h-4 w-4" />Agenda (CSV)</a>
        {only && !mine.length && <p className="text-sm text-slate-300">Tap “Add to my itinerary” under any session to build your own schedule.</p>}
      </div>
    </div>
  );
}

/** Wraps a session card: the itinerary button, and hidden when “My itinerary” is on and this session is not saved. */
export function ItineraryItem({ id, children }: { id: string; children: React.ReactNode }) {
  const saved = useSaved().includes(id);
  return (
    <div id={`s-${id}`} className="itin-item grid scroll-mt-28 grid-rows-[1fr_auto] rounded-2xl target:ring-2 target:ring-lnh-sky" data-saved={saved ? "" : undefined}>
      {children}
      <button type="button" onClick={() => { const ids = read(); write(saved ? ids.filter((x) => x !== id) : [...ids, id]); }} aria-pressed={saved}
        className={cn("mt-1.5 inline-flex min-h-[36px] items-center gap-1.5 text-xs", saved ? "font-semibold text-lnh-gold" : "text-slate-400 hover:text-white")}>
        <Star className={cn("h-3.5 w-3.5", saved && "fill-current")} />{saved ? "In my itinerary" : "Add to my itinerary"}</button>
    </div>
  );
}
