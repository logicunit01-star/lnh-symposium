"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Item = { id: string; title: string; kind: string; label: string; hall: string; start: string; end: string; href: string; people: string };
const TZ = "Asia/Karachi";
const t24 = (d: Date | string) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const dayKey = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
const longDate = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TZ });
const KIND: Record<string, string> = { PLENARY: "#f59e0b", DEBATE: "#d946ef", WORKSHOP: "#eab308", BREAK: "#64748b", PANEL: "#a78bfa", SCIENTIFIC: "#22d3ee", KEYNOTE: "#f43f5e", CEREMONY: "#94a3b8" };

export function NowBoard({ items, eventName, theme, hall, live }: { items: Item[]; eventName: string; theme: string; hall: string; live: boolean }) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const reload = setInterval(() => router.refresh(), 5 * 60_000);
    return () => { clearInterval(tick); clearInterval(reload); };
  }, [router]);
  const rows = useMemo(() => {
    if (now == null) return [];
    const today = dayKey(new Date(now));
    const mine = items.filter((i) => !hall || i.hall === hall);
    const halls = [...new Set(mine.map((i) => i.hall))].sort((a, b) => a.localeCompare(b));
    return halls.map((h) => {
      const list = mine.filter((i) => i.hall === h).sort((a, b) => a.start.localeCompare(b.start));
      const cur = list.find((i) => +new Date(i.start) <= now && now < +new Date(i.end));
      const next = list.find((i) => +new Date(i.start) > now && dayKey(i.start) === today);
      return { hall: h, cur, next };
    }).filter((r) => r.cur || r.next);
  }, [items, hall, now]);
  const upcoming = useMemo(() => (now == null ? null : items.filter((i) => (!hall || i.hall === hall) && +new Date(i.start) > now).sort((a, b) => a.start.localeCompare(b.start))[0] ?? null), [items, hall, now]);
  const left = (end: string) => { const m = Math.max(0, Math.round((+new Date(end) - (now ?? 0)) / 60_000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`; };

  return (
    <main className="min-h-screen bg-[#040B1E] px-6 py-6 text-white sm:px-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-sky-300">{eventName}</p>
          <h1 className="mt-1 font-display text-4xl font-bold sm:text-5xl">{hall ? hall : "Now & Next"}</h1>
          <p className="mt-1 text-slate-400">{theme}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-5xl font-bold tabular-nums sm:text-6xl">{now ? t24(new Date(now)) : "--:--"}</p>
          <p className="text-slate-400">{now ? longDate(new Date(now)) : ""}</p>
        </div>
      </header>
      {!live ? <p className="mt-16 text-center text-2xl text-slate-300">The programme will appear here once the agenda is published.</p>
        : now != null && !rows.length ? (
          <div className="mt-16 text-center">
            <p className="text-3xl font-semibold">Nothing is running {hall ? "in this hall " : ""}right now.</p>
            {upcoming && <p className="mt-4 text-xl text-slate-300">Next: <span className="font-semibold text-white">{upcoming.title}</span> · {upcoming.hall} · {dayKey(upcoming.start) === dayKey(new Date(now)) ? t24(upcoming.start) : `${longDate(upcoming.start)}, ${t24(upcoming.start)}`}</p>}
          </div>
        ) : (
          <ul className={`mt-6 grid gap-4 ${hall ? "" : "lg:grid-cols-2 2xl:grid-cols-3"}`}>
            {rows.map(({ hall: h, cur, next }) => (
              <li key={h} className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                {!hall && <p className="border-b border-white/10 bg-white/[0.04] px-5 py-3 text-lg font-bold text-sky-200">{h}</p>}
                <div className="flex h-full flex-col">
                  <div className="flex-1 p-5" style={{ boxShadow: cur ? `inset 6px 0 0 ${KIND[cur.kind] ?? "#22d3ee"}` : undefined }}>
                    <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">{cur ? "● Now" : "Now"}</p>
                    {cur ? <>
                      <p className={`mt-1 font-display font-bold leading-snug ${hall ? "text-5xl" : "text-2xl"}`}>{cur.title}</p>
                      <p className={`mt-2 text-slate-300 ${hall ? "text-2xl" : ""}`}>{cur.label} · {t24(cur.start)}–{t24(cur.end)} · <span className="text-emerald-300">{left(cur.end)}</span></p>
                      {cur.people && <p className={`mt-1 text-slate-400 ${hall ? "text-xl" : "text-sm"}`}>{cur.people}</p>}
                    </> : <p className="mt-1 text-xl text-slate-400">Free</p>}
                  </div>
                  <div className="border-t border-white/10 bg-white/[0.02] p-5">
                    <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Next</p>
                    {next ? <><p className={`mt-1 font-semibold leading-snug ${hall ? "text-2xl" : "text-lg"}`}>{next.title}</p><p className="mt-1 text-slate-300">{t24(next.start)}–{t24(next.end)} · {next.label}</p></>
                      : <p className="mt-1 text-slate-400">Nothing more today</p>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      <footer className="mt-8 text-center text-xs text-slate-500">Pakistan time · updates automatically · symposium2027.lnh.edu.pk/agenda</footer>
    </main>
  );
}
