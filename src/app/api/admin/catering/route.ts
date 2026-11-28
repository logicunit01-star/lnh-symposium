import { apiUser } from "@/lib/auth";
import { cateringData, cateringExport } from "@/lib/catering";
import { xlsxResponse } from "@/lib/xlsx";
import { cateringSheets } from "@/lib/xlsx-reports";

export const dynamic = "force-dynamic";

/** Catering headcounts as Excel (LNH, 29 Nov 2026). Same figures as Admin → Catering. */
export async function GET() {
  if (!(await apiUser("catering"))) return new Response("Forbidden", { status: 403 });
  return xlsxResponse(`catering-headcounts-${new Date().toISOString().slice(0, 10)}.xlsx`, cateringSheets(cateringExport(await cateringData())));
}
