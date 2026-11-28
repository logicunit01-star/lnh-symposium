"use client";
import { memo, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ArrowUpRight, Maximize2, Navigation } from "lucide-react";
import DATA from "@/lib/venue-map.json";
import { CAMPUS_SVG } from "./campus-map-svg";
import { cn } from "@/lib/utils";

/**
 * Interactive campus venue map approved by Dr. Asad (LNH, 27 Nov 2026), integrated on /venues (29 Nov 2026).
 * Map drawing and venue data come from LNH's "LNH Symposium Venue Map - for Logic Unit.zip" (index.html + venues-data.json).
 * Behaviour as in LNH's page: venue buttons and numbered pins select a venue, the map zooms to its building(s), ?v=<slug> opens a venue
 * (same link style as before, e.g. /venues?v=building-k). Added for the portal: once the programme is released, that venue's sessions per day.
 */
type Room = { name: string; floor: string; gate: string; directions: string; seats: number | null; note: string };
type Group = { slug: string; title: string; points: number[]; cat: string; color: string; gate: string; howto: string; floors: string[]; note: string; gmaps: string; rooms: Room[] };
export type VenueSession = { title: string; time: string; room: string; dept: string | null };

const groups = DATA.groups as Group[];
const gates = DATA.gates as { name: string; sub: string; gmaps: string }[];
const cats = DATA.cats as Record<string, { color: string; label: string }>;
const bySlug = Object.fromEntries(groups.map((g) => [g.slug, g]));
const byPoint: Record<number, Group> = {};
groups.forEach((g) => g.points.forEach((p) => (byPoint[p] = g)));
export const VENUE_SLUGS = groups.map((g) => g.slug);

/** The drawing never re-renders: the map's state lives on its DOM nodes (selected pins and buildings, zoom). */
const Drawing = memo(function Drawing({ host }: { host: RefObject<HTMLDivElement> }) {
  return <div ref={host} className="vm-scroll" tabIndex={0} aria-label="Campus map (scroll sideways on small screens)" dangerouslySetInnerHTML={{ __html: CAMPUS_SVG }} />;
}, () => true);

export function CampusVenueMap({ initial, days, released, sessions, qrSvg, shareUrl }: {
  initial?: string; days: { key: string; label: string }[]; released: boolean;
  /** slug → day → sessions (only venues with scientific sessions) */
  sessions: Record<string, Record<string, VenueSession[]>>;
  qrSvg?: string; shareUrl: string;
}) {
  const start = initial && bySlug[initial] ? initial : "registration";
  const [sel, setSel] = useState(start);
  const [day, setDay] = useState(days[0]?.key ?? "");
  const [zoomed, setZoomed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<{ full: number[]; cur: number[]; anim: number }>({ full: [], cur: [], anim: 0 });
  const g = bySlug[sel] ?? bySlug.registration;

  const svg = () => host.current?.querySelector("svg") as SVGSVGElement | null;
  const setBox = useCallback((b: number[]) => {
    const s = svg(); if (!s) return;
    const v = view.current; v.cur = b;
    s.setAttribute("viewBox", b.map((n) => n.toFixed(1)).join(" "));
    const z = b[2] / v.full[2], f = Math.pow(z, 0.85);
    s.querySelectorAll<SVGGElement>(".sc").forEach((e) => e.setAttribute("transform", `translate(${e.dataset.x},${e.dataset.y}) scale(${(Number(e.dataset.k) * f).toFixed(3)})`));
    setZoomed(z < 0.98);
  }, []);
  const zoomTo = useCallback((b: number[], animate: boolean) => {
    const v = view.current;
    cancelAnimationFrame(v.anim);
    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setBox(b); return; }
    const a = v.cur.slice(), t0 = performance.now(), D = 550;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / D), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      setBox(a.map((x, i) => x + (b[i] - x) * e));
      if (k < 1) v.anim = requestAnimationFrame(step);
    };
    v.anim = requestAnimationFrame(step);
  }, [setBox]);
  /** Bounding box of the selected building(s) and pin(s), padded, at the map's aspect ratio. */
  const boxFor = useCallback(() => {
    const s = svg(), F = view.current.full; if (!s) return F.slice();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (a: number, b: number, c: number, d: number) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d); };
    s.querySelectorAll<SVGGraphicsElement>(".hb.sel").forEach((p) => { const b = p.getBBox(); add(b.x, b.y, b.x + b.width, b.y + b.height); });
    s.querySelectorAll<SVGGElement>(".pin.on .sc").forEach((e) => { const x = Number(e.dataset.x), y = Number(e.dataset.y); add(x - 25, y - 45, x + 25, y + 5); });
    if (!isFinite(x0)) return F.slice();
    const pad = 80, asp = F[2] / F[3];
    let w = Math.max(x1 - x0 + pad * 2, 820), h = Math.max(y1 - y0 + pad * 2, w / asp);
    w = Math.max(w, h * asp); h = w / asp;
    w = Math.min(w, F[2]); h = Math.min(h, F[3]);
    let x = (x0 + x1) / 2 - w / 2, y = (y0 + y1) / 2 - h / 2;
    x = Math.min(Math.max(x, F[0]), F[0] + F[2] - w); y = Math.min(Math.max(y, F[1]), F[1] + F[3] - h);
    return [x, y, w, h];
  }, []);

  /** Highlight the venue's pins and buildings on the drawing. */
  const paint = useCallback((slug: string) => {
    const s = svg(); const gr = bySlug[slug]; if (!s || !gr) return;
    s.querySelectorAll<SVGGElement>(".pin").forEach((p) => { const on = gr.points.includes(Number(p.dataset.n)); p.classList.toggle("on", on); p.classList.toggle("dim", !on); p.setAttribute("aria-pressed", String(on)); });
    s.querySelectorAll<SVGPathElement>(".hb").forEach((p) => {
      const on = (p.dataset.points ?? "").split(" ").some((n) => gr.points.includes(Number(n)));
      p.classList.toggle("sel", on);
      p.style.fill = on ? `${gr.color}66` : ""; p.style.stroke = on ? gr.color : "";
    });
  }, []);

  const go = useCallback((slug: string, user: boolean) => {
    setSel(slug); paint(slug);
    zoomTo(boxFor(), user);
    if (user) {
      try { const u = new URL(window.location.href); u.searchParams.set("v", slug); u.hash = "guide"; window.history.replaceState(window.history.state, "", u); } catch { /* ignore */ }
    }
  }, [paint, zoomTo, boxFor]);

  // wire the drawing once: initial view box, pins as buttons, the starting venue
  useEffect(() => {
    const s = svg(); if (!s) return;
    const vb = s.viewBox.baseVal;
    view.current.full = [vb.x, vb.y, vb.width, vb.height]; view.current.cur = view.current.full.slice();
    const offs: (() => void)[] = [];
    s.querySelectorAll<SVGGElement>(".pin").forEach((p) => {
      const act = () => { const gr = byPoint[Number(p.dataset.n)]; if (gr) go(gr.slug, true); };
      const key = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } };
      p.addEventListener("click", act); p.addEventListener("keydown", key);
      offs.push(() => { p.removeEventListener("click", act); p.removeEventListener("keydown", key); });
    });
    paint(start);
    if (initial && bySlug[initial]) zoomTo(boxFor(), false); // a shared link opens zoomed on its venue
    return () => { offs.forEach((f) => f()); cancelAnimationFrame(view.current.anim); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gateLink = (name: string) => gates.find((x) => x.name === name)?.gmaps;
  const gl = gateLink(g.gate);
  const list = sessions[g.slug];
  const daySessions = list?.[day] ?? [];

  return (
    <div className="vmap">
      <nav className="flex flex-wrap gap-2" aria-label="Venues">
        {groups.map((x) => (
          <button key={x.slug} type="button" aria-pressed={x.slug === g.slug} onClick={() => go(x.slug, true)}
            className={cn("inline-flex max-w-full items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-left text-sm font-semibold transition",
              x.slug === g.slug ? "border-white bg-white/10 text-white ring-1 ring-white" : "border-white/15 bg-white/[0.03] text-slate-200 hover:border-white/40")}>
            <span className="vm-n" style={{ background: x.color }}>{x.points.join("/")}</span>{x.title}
          </button>
        ))}
      </nav>

      <div className="vm-frame mt-4 overflow-hidden rounded-2xl">
        <div className="relative">
          {zoomed && (
            <button type="button" onClick={() => zoomTo(view.current.full.slice(), true)}
              className="vm-full absolute left-2.5 top-2.5 z-[2] inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold">
              <Maximize2 className="h-4 w-4" />Show full map
            </button>
          )}
          {/* the drawing scrolls sideways on small screens (min width 980 px), as in LNH's page */}
          <Drawing host={host} />
        </div>
        <div className="vm-hint flex flex-wrap justify-between gap-x-4 gap-y-1 px-3 py-2 text-[13px]">
          <span>Start at the Main Registration Desk (1) · map not to scale</span>
          <span className="flex flex-wrap gap-x-3 gap-y-1">{Object.values(cats).map((c) => <span key={c.label} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />{c.label}</span>)}</span>
        </div>
      </div>

      <section className="card mt-4 p-5 sm:p-6" aria-live="polite">
        <h2 className="flex items-center gap-2.5 font-display text-xl font-bold text-white sm:text-2xl"><span className="vm-n vm-n-lg" style={{ background: g.color }}>{g.points.join("/")}</span>{g.title}</h2>
        <p className="mt-3 rounded-xl bg-white/5 px-3.5 py-2.5 text-[15px] text-slate-200">
          {g.note ? g.note : <>Enter from <b className="text-lnh-rose">{g.gate}</b>{g.rooms[0]?.directions ? ` · ${g.rooms[0].directions}` : ""}</>}
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-[13px] text-slate-400">
          {g.floors.length > 0 && <span className="rounded-lg border border-white/10 px-2 py-0.5">{g.floors.join(", ")}</span>}
          {g.rooms.length > 0 && <span className="rounded-lg border border-white/10 px-2 py-0.5">{g.rooms.length} room{g.rooms.length > 1 ? "s" : ""}</span>}
          <span className="rounded-lg border border-white/10 px-2 py-0.5">Nearest: {g.gate}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {gl && <a className="btn-ghost btn-sm normal-case" href={gl} target="_blank" rel="noopener noreferrer"><Navigation className="h-4 w-4" />Navigate to {g.gate}<ArrowUpRight className="h-3.5 w-3.5" /></a>}
          {g.gmaps && <a className="btn-ghost btn-sm normal-case" href={g.gmaps} target="_blank" rel="noopener noreferrer">Open {g.title} in Google Maps<ArrowUpRight className="h-3.5 w-3.5" /></a>}
        </div>
        {g.rooms.length > 0 && (
          <ul className="mt-4 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {g.rooms.map((r) => (
              <li key={r.name} className="border-t border-white/10 py-2.5">
                <p className="font-semibold text-white">{r.name}{r.note && <span className="ml-1.5 rounded-md bg-white/5 px-1.5 py-px text-xs font-normal text-slate-400">{r.note}</span>}</p>
                <p className="text-sm text-slate-400">{r.floor} · {r.gate}</p>
                {r.directions && <p className="text-sm text-slate-400">{r.directions}</p>}
              </li>
            ))}
          </ul>
        )}
        {list && days.length > 0 && (
          <div className="mt-5 border-t border-white/10 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Scientific sessions here</p>
            <div className="mt-2 flex flex-wrap gap-2">{days.map((d) => (
              <button key={d.key} type="button" onClick={() => setDay(d.key)} aria-pressed={day === d.key}
                className={cn("rounded-full px-4 py-1.5 text-xs font-semibold", day === d.key ? "bg-[#006B96] text-snow" : "bg-white/5 text-slate-300")}>{d.label}</button>
            ))}</div>
            {!released ? <p className="mt-3 text-sm text-slate-400">Session allocation for this venue is shown here once the scientific programme is released.</p>
              : daySessions.length ? (
                <ul className="mt-3 divide-y divide-white/10 text-sm">{daySessions.map((s, i) => (
                  <li key={i} className="py-2"><span className="mono text-xs text-lnh-sky">{s.time}</span> <span className="text-white">{s.title}</span><span className="block text-xs text-slate-400">{s.room}{s.dept ? ` · ${s.dept}` : ""}</span></li>
                ))}</ul>
              ) : <p className="mt-3 text-sm text-slate-400">No scientific sessions at this venue on this day.</p>}
          </div>
        )}
      </section>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {gates.map((x) => (
          <div key={x.name} className="card p-4">
            <p className="text-white"><b className="text-lnh-rose">{x.name}</b> · {x.sub}</p>
            <a className="btn-ghost btn-sm mt-2 normal-case" href={x.gmaps} target="_blank" rel="noopener noreferrer">Directions in Google Maps<ArrowUpRight className="h-3.5 w-3.5" /></a>
          </div>
        ))}
      </div>

      {qrSvg && (
        <div className="card mt-4 flex items-center gap-4 p-4">
          <div className="vm-qr h-[88px] w-[88px] shrink-0 rounded-md p-1 [&>svg]:h-full [&>svg]:w-full" aria-hidden dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <div><p className="font-semibold text-white">Share this page</p><p className="text-sm text-slate-400">Scan to open the venue map on your phone: {shareUrl.replace(/^https?:\/\//, "")}</p></div>
        </div>
      )}
    </div>
  );
}
