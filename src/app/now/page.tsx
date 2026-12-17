import type { Metadata } from "next";
import { getEvent } from "@/lib/event";
import { getProgramme } from "@/lib/queries";
import { nowItems } from "@/lib/now-items";
import { staffPreview } from "@/components/site/ComingSoon";
import { NowBoard } from "./NowBoard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Now & Next", robots: { index: false } };

/**
 * 17 Dec 2026: "Now & Next" for the screens at the venue: per hall, what is on now and what comes next, with a clock.
 * Full screen, no site menu; updates every 15 seconds and reloads the programme every 5 minutes.
 * ?hall=<name> shows one hall only (a screen outside that room). Public once the agenda is live; staff can preview before.
 */
export default async function NowPage({ searchParams }: { searchParams: { hall?: string } }) {
  const ev = await getEvent();
  const ok = ev.agendaLive || (await staffPreview());
  const items = ok ? nowItems(await getProgramme()) : [];
  return <NowBoard items={items} eventName={ev.name} theme={ev.theme} hall={searchParams.hall ?? ""} live={ok} />;
}
