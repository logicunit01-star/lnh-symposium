"use client";
import { memo, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ArrowDown, ArrowUpRight, Maximize2, Minus, Navigation, Plus } from "lucide-react";
import DATA from "@/lib/venue-map.json";
import { CAMPUS_SVG } from "./campus-map-svg";
import { cn } from "@/lib/utils";

/**
 * Interactive campus venue map approved by Dr. Asad (LNH, 27 Nov 2026), integrated on /venues (29 Nov 2026).
 * Map drawing and venue data come from LNH's "LNH Symposium Venue Map - for Logic Unit.zip" (index.html + venues-data.json).
 * Venue buttons and numbered pins select a venue, the map zooms to its building(s), ?v=<slug> opens a venue (e.g. /venues?v=building-k).
 * Added for the portal: once the programme is released, that venue's sessions per day.
 * Phones (29 Nov 2026): a venue drop-down instead of 17 buttons; the map fills a tall frame (no sideways scrolling), zooms closer on the
 * venue, pins and labels keep a readable on-screen size, and the map can be dragged, pinched and zoomed with + / −.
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
/** pin size on screen relative to LNH's desktop page (map 1863 units shown about 1230 px wide) */
const PIN_PX = 1230 / 1863;

/** The drawing never re-renders: the map's state lives on its DOM nodes (selected pins and buildings, zoom). */
const Drawing = memo(function Drawing({ host }: { host: RefObject<HTMLDivElement> }) {
  return <div ref={host} className="vm-svg" dangerouslySetInnerHTML={{ __html: CAMPUS_SVG }} />;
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
  const stage = useRef<HTMLDivElement>(null);
  const view = useRef<{ map: number[]; cur: number[]; anim: number }>({ map: [], cur: [], anim: 0 });
  const g = bySlug[sel] ?? bySlug.registration;

  const svg = () => host.current?.querySelector("svg") as SVGSVGElement | null;
  const frame = () => { const r = stage.current?.getBoundingClientRect(); return { w: r?.width || 1, h: r?.height || 1 }; };
  const small = () => frame().w < 640;
  /** Width / height of the frame; every view box is shaped to it, so the map fills the frame. */
  const aspect = () => { const f = frame(); return f.w / f.h; };
  /** Grow a box to the frame's shape around its centre, never wider than needed for the whole map, and keep it over the map. */
  const shape = useCallback((b: number[]) => {
    const M = view.current.map, asp = aspect();
    let [x, y, w, h] = b;
    const cx = x + w / 2, cy = y + h / 2;
    if (w / h < asp) w = h * asp; else h = w / asp;
    const fullW = Math.max(M[2], M[3] * asp); // whole map visible
    if (w > fullW) { w = fullW; h = w / asp; }
    x = cx - w / 2; y = cy - h / 2;
    x = w >= M[2] ? M[0] + (M[2] - w) / 2 : Math.min(Math.max(x, M[0]), M[0] + M[2] - w);
    y = h >= M[3] ? M[1] + (M[3] - h) / 2 : Math.min(Math.max(y, M[1]), M[1] + M[3] - h);
    return [x, y, w, h];
  }, []);
  const fullBox = useCallback(() => shape(view.current.map.slice()), [shape]);

  const setBox = useCallback((b: number[]) => {
    const s = svg(); if (!s) return;
    const v = view.current; v.cur = b;
    s.setAttribute("viewBox", b.map((n) => n.toFixed(1)).join(" "));
    // map units per screen pixel; pins keep about the same on-screen size at every zoom and screen width
    const f = frame(), u = Math.max(b[2] / f.w, b[3] / f.h);
    const k = u * PIN_PX * (f.w < 640 ? 1.1 : 1);
    s.querySelectorAll<SVGGElement>(".sc").forEach((e) => e.setAttribute("transform", `translate(${e.dataset.x},${e.dataset.y}) scale(${(Number(e.dataset.k) * k).toFixed(3)})`));
    s.classList.toggle("vm-far", u > 2.4); // very zoomed out on a small screen: hide the labels of the other pins
    setZoomed(b[2] < fullBox()[2] * 0.98);
  }, [fullBox]);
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
  /** Bounding box of the selected building(s) and pin(s), padded, shaped to the frame. Phones zoom closer. */
  const boxFor = useCallback(() => {
    const s = svg(); if (!s) return fullBox();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (a: number, b: number, c: number, d: number) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d); };
    s.querySelectorAll<SVGGraphicsElement>(".hb.sel").forEach((p) => { const b = p.getBBox(); add(b.x, b.y, b.x + b.width, b.y + b.height); });
    s.querySelectorAll<SVGGElement>(".pin.on .sc").forEach((e) => { const x = Number(e.dataset.x), y = Number(e.dataset.y); add(x - 25, y - 45, x + 25, y + 5); });
    if (!isFinite(x0)) return fullBox();
    const pad = small() ? 50 : 80, min = small() ? 420 : 820;
    const w = Math.max(x1 - x0 + pad * 2, min), h = Math.max(y1 - y0 + pad * 2, min / aspect());
    return shape([(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]);
  }, [fullBox, shape]);
  /** Zoom by a factor around a point in map units (default: the centre). */
  const zoomBy = useCallback((factor: number, at?: [number, number], animate = false) => {
    const [x, y, w, h] = view.current.cur;
    const nw = Math.min(Math.max(w / factor, 220), fullBox()[2]), nh = nw / aspect();
    const [px, py] = at ?? [x + w / 2, y + h / 2];
    const rx = (px - x) / w, ry = (py - y) / h;
    zoomTo(shape([px - rx * nw, py - ry * nh, nw, nh]), animate);
  }, [zoomTo, shape, fullBox]);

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

  // wire the drawing once: view box, pins as buttons, drag / pinch / ctrl+wheel, the starting venue
  useEffect(() => {
    const s = svg(), st = stage.current; if (!s || !st) return;
    const vb = s.viewBox.baseVal;
    view.current.map = [vb.x, vb.y, vb.width, vb.height];
    s.setAttribute("preserveAspectRatio", "xMidYMid meet");
    setBox(fullBox());
    const offs: (() => void)[] = [];
    const on = <K extends keyof HTMLElementEventMap>(el: EventTarget, ev: K | string, fn: (e: any) => void, o?: AddEventListenerOptions) => { el.addEventListener(ev, fn, o); offs.push(() => el.removeEventListener(ev, fn, o)); };
    let dragged = false;
    s.querySelectorAll<SVGGElement>(".pin").forEach((p) => {
      const act = () => { if (dragged) return; const gr = byPoint[Number(p.dataset.n)]; if (gr) go(gr.slug, true); };
      on(p, "click", act);
      on(p, "keydown", (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } });
    });
    // screen point → map units
    const toMap = (cx: number, cy: number): [number, number] => {
      const r = st.getBoundingClientRect(), [x, y, w, h] = view.current.cur;
      const u = Math.max(w / r.width, h / r.height), ox = (r.width - w / u) / 2, oy = (r.height - h / u) / 2;
      return [x + (cx - r.left - ox) * u, y + (cy - r.top - oy) * u];
    };
    const pts = new Map<number, { x: number; y: number }>();
    let startBox: number[] = [], startPts: { x: number; y: number }[] = [], moved = 0;
    on(st, "pointerdown", (e: PointerEvent) => {
      if ((e.target as Element).closest("button")) return;
      cancelAnimationFrame(view.current.anim);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      startBox = view.current.cur.slice(); startPts = [...pts.values()].map((p) => ({ ...p })); moved = 0; dragged = false;
    });
    on(st, "pointermove", (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const now = [...pts.values()], r = st.getBoundingClientRect();
      const [x, y, w, h] = startBox, u = Math.max(w / r.width, h / r.height);
      if (now.length === 1 && startPts.length === 1) {
        const dx = now[0].x - startPts[0].x, dy = now[0].y - startPts[0].y;
        moved = Math.max(moved, Math.hypot(dx, dy));
        if (moved < 6) return;
        dragged = true; st.setPointerCapture?.(e.pointerId);
        setBox(shape([x - dx * u, y - dy * u, w, h]));
      } else if (now.length === 2 && startPts.length === 2) {
        dragged = true;
        const d0 = Math.hypot(startPts[0].x - startPts[1].x, startPts[0].y - startPts[1].y) || 1, d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y) || 1;
        const m0 = { x: (startPts[0].x + startPts[1].x) / 2, y: (startPts[0].y + startPts[1].y) / 2 }, m1 = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
        const nw = Math.min(Math.max(w * d0 / d1, 220), fullBox()[2]), nh = nw / aspect(), nu = Math.max(nw / r.width, nh / r.height);
        // keep the map point under the first midpoint under the moving midpoint
        const ox = (r.width - w / u) / 2, oy = (r.height - h / u) / 2, mx = x + (m0.x - r.left - ox) * u, my = y + (m0.y - r.top - oy) * u;
        const nox = (r.width - nw / nu) / 2, noy = (r.height - nh / nu) / 2;
        setBox(shape([mx - (m1.x - r.left - nox) * nu, my - (m1.y - r.top - noy) * nu, nw, nh]));
      }
    });
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      startBox = view.current.cur.slice(); startPts = [...pts.values()].map((p) => ({ ...p }));
      if (!pts.size) setTimeout(() => { dragged = false; }, 0);
    };
    on(st, "pointerup", up); on(st, "pointercancel", up);
    // desktop: Ctrl/⌘ + wheel zooms (plain wheel keeps scrolling the page)
    on(st, "wheel", (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.25 : 0.8, toMap(e.clientX, e.clientY)); }, { passive: false });
    // keep the view in shape when the frame is resized (rotation, window width)
    let last = frame().w;
    const ro = new ResizeObserver(() => { const w = frame().w; if (Math.abs(w - last) < 2) return; last = w; setBox(shape(view.current.cur)); });
    ro.observe(st); offs.push(() => ro.disconnect());
    paint(start);
    // a shared link opens zoomed on its venue; phones always start zoomed on the selected venue (the whole campus is too small to read)
    if ((initial && bySlug[initial]) || small()) zoomTo(boxFor(), false);
    return () => { offs.forEach((f) => f()); cancelAnimationFrame(view.current.anim); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gateLink = (name: string) => gates.find((x) => x.name === name)?.gmaps;
  const gl = gateLink(g.gate);
  const list = sessions[g.slug];
  const daySessions = list?.[day] ?? [];
  const ctl = "vm-ctl grid h-10 w-10 place-items-center rounded-lg";

  return (
    <div className="vmap">
      {/* phones and small tablets: one drop-down grouped by kind of venue */}
      <label className="block md:hidden">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">Choose a venue</span>
        <span className="relative flex items-center">
          <span className="vm-n pointer-events-none absolute left-2.5" style={{ background: g.color }}>{g.points.join("/")}</span>
          <select value={g.slug} onChange={(e) => go(e.target.value, true)} aria-label="Venue"
            className="w-full appearance-none rounded-xl border border-white/15 bg-white/5 py-3 pl-12 pr-10 text-base font-semibold text-white">
            {Object.entries(cats).map(([k, c]) => {
              const list = groups.filter((x) => x.cat === k);
              return list.length ? <optgroup key={k} label={c.label}>{list.map((x) => <option key={x.slug} value={x.slug}>{x.points.join("/")}. {x.title}</option>)}</optgroup> : null;
            })}
          </select>
          <ArrowDown className="pointer-events-none absolute right-3 h-4 w-4 text-slate-400" />
        </span>
      </label>
      {/* larger tablets and computers: a button per venue */}
      <nav className="hidden flex-wrap gap-2 md:flex" aria-label="Venues">
        {groups.map((x) => (
          <button key={x.slug} type="button" aria-pressed={x.slug === g.slug} onClick={() => go(x.slug, true)}
            className={cn("inline-flex max-w-full items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-left text-sm font-semibold transition",
              x.slug === g.slug ? "border-white bg-white/10 text-white ring-1 ring-white" : "border-white/15 bg-white/[0.03] text-slate-200 hover:border-white/40")}>
            <span className="vm-n" style={{ background: x.color }}>{x.points.join("/")}</span>{x.title}
          </button>
        ))}
      </nav>

      <div className="vm-frame mt-4 overflow-hidden rounded-2xl">
        <div ref={stage} className="vm-stage relative" role="group" aria-label="Campus map: drag to move, pinch or use + and − to zoom, tap a numbered pin for its details">
          <Drawing host={host} />
          {zoomed && (
            <button type="button" onClick={() => zoomTo(fullBox(), true)}
              className="vm-ctl absolute left-2.5 top-2.5 z-[2] inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold">
              <Maximize2 className="h-4 w-4" />Full map
            </button>
          )}
          <div className="absolute right-2.5 top-2.5 z-[2] flex flex-col gap-1.5">
            <button type="button" onClick={() => zoomBy(1.6, undefined, true)} className={ctl} aria-label="Zoom in"><Plus className="h-5 w-5" /></button>
            <button type="button" onClick={() => zoomBy(1 / 1.6, undefined, true)} className={ctl} aria-label="Zoom out"><Minus className="h-5 w-5" /></button>
          </div>
          {/* phones: the selected venue, with a jump to its details below the map */}
          <a href="#venue-details" className="vm-ctl absolute inset-x-2.5 bottom-2.5 z-[2] flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold sm:hidden">
            <span className="vm-n" style={{ background: g.color }}>{g.points.join("/")}</span>
            <span className="min-w-0 flex-1 truncate">{g.title}</span>
            <span className="flex shrink-0 items-center gap-1 text-xs font-medium" style={{ color: "#0B3B6F" }}>Details<ArrowDown className="h-3.5 w-3.5" /></span>
          </a>
        </div>
        <div className="vm-hint flex flex-wrap justify-between gap-x-4 gap-y-1 px-3 py-2 text-[13px]">
          <span>Start at the Main Registration Desk (1) · map not to scale<span className="hidden sm:inline"> · Ctrl + scroll to zoom</span></span>
          <span className="flex flex-wrap gap-x-3 gap-y-1">{Object.values(cats).map((c) => <span key={c.label} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />{c.label}</span>)}</span>
        </div>
      </div>

      <section id="venue-details" className="card mt-4 scroll-mt-24 p-5 sm:p-6" aria-live="polite">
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
