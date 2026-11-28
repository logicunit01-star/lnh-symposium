import { apiUser, staffScope } from "@/lib/auth";
import { dailySheet, workshopDates } from "@/lib/wp";
import { xlsxResponse } from "@/lib/xlsx";
import { dailySheets } from "@/lib/xlsx-reports";
import { fmtDate, ymdPk } from "@/lib/utils";

export const dynamic = "force-dynamic";
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Daily requirements as Excel (LNH, 29 Nov 2026): ?date=YYYY-MM-DD for one day, or ?from=&to= for a range (at most 62 days), as on the page. */
export async function GET(req: Request) {
  const u = await apiUser("workshops");
  if (!u) return new Response("Forbidden", { status: 403 });
  const sc = await staffScope(u);
  const q = new URL(req.url).searchParams;
  let from = YMD.test(q.get("from") ?? "") ? q.get("from")! : null, to = YMD.test(q.get("to") ?? "") ? q.get("to")! : null;
  if (from && !to) to = from;
  if (to && !from) from = to;
  if (from && to && from > to) [from, to] = [to, from];
  const long = (d: string) => fmtDate(new Date(`${d}T12:00:00+05:00`), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  let dates: string[], label: string;
  if (from && to) {
    if ((new Date(to).getTime() - new Date(from).getTime()) / 864e5 > 62) return new Response("Choose a range of at most two months.", { status: 400 });
    dates = (await workshopDates(sc)).filter((d) => d >= from! && d <= to!);
    label = `${long(from)} to ${long(to)}`;
  } else {
    const today = ymdPk(new Date());
    const all = await workshopDates(sc);
    const date = YMD.test(q.get("date") ?? "") ? q.get("date")! : all.find((d) => d >= today) ?? all[0] ?? today;
    dates = [date]; label = long(date);
  }
  const days = await Promise.all(dates.map(async (d) => [d, await dailySheet(d, sc)] as [string, Awaited<ReturnType<typeof dailySheet>>]));
  const name = from && to ? `daily-requirements-${from}-to-${to}.xlsx` : `daily-requirements-${dates[0]}.xlsx`;
  return xlsxResponse(name, dailySheets(days, label));
}
