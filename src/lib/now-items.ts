import "server-only";
import type { ProgrammeSession } from "./queries";
import { SESSION_TYPE_LABEL, sessionKind } from "./utils";

/** 17 Dec 2026: the plain items used by the homepage "Happening now" strip (18 Dec: the /now screen was removed). */
export type NowItem = { id: string; title: string; kind: string; label: string; hall: string; start: string; end: string; href: string; people: string };
export const nowItems = (all: ProgrammeSession[]): NowItem[] => all.map((p) => {
  const kind = sessionKind(p);
  return {
    id: p.id, title: p.title, kind, label: SESSION_TYPE_LABEL[kind] ?? kind,
    hall: p.hall || (p.venue ? p.venue.name : "") || "Venue to be announced",
    start: p.startsAt.toISOString(), end: p.endsAt.toISOString(),
    href: p.type === "BREAK" ? "/agenda" : `/${p.type === "WORKSHOP" ? "workshops" : "sessions"}/${p.slug}`,
    people: p.speakers.slice(0, 3).map(({ speaker }) => [speaker.title, speaker.name].filter(Boolean).join(" ")).join(", "),
  };
});
