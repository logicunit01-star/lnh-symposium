import "server-only";
import { deflateRawSync } from "zlib";

/**
 * Excel (.xlsx) export without extra packages (LNH, 29 Nov 2026: an Excel option wherever a PDF report can be downloaded).
 * A workbook is a zip of a few XML parts; text goes in as inline strings (never formulas), dates as real Excel dates in
 * Pakistan time. Each sheet: optional title and subtitle rows, a bold navy header row with filters, frozen below the header.
 */
export type Cell = string | number | boolean | Date | null | undefined;
export type Sheet = { name: string; title?: string; subtitle?: string; columns: (string | { h: string; w?: number })[]; rows: Cell[][]; totals?: Cell[] };

const PKT_MS = 5 * 3600e3;
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colName = (i: number) => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const isMidnightPk = (d: Date) => (d.getTime() + PKT_MS) % 864e5 === 0;

// styles: 0 normal · 1 header · 2 date+time · 3 title · 4 subtitle · 5 wrapped text · 6 date only · 7 totals (bold)
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="dd mmm yyyy hh:mm"/><numFmt numFmtId="165" formatCode="ddd dd mmm yyyy"/></numFmts>
<fonts count="5"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF232667"/><name val="Calibri"/></font><font><sz val="9"/><color rgb="FF5C6B8C"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF232667"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF2F8"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF232667"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>
<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cellXml(ref: string, v: Cell, style = 0): string {
  if (v === null || v === undefined || v === "") return style ? `<c r="${ref}" s="${style}"/>` : "";
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return "";
    const serial = (v.getTime() + PKT_MS) / 864e5 + 25569;
    return `<c r="${ref}" s="${style === 7 ? 7 : isMidnightPk(v) ? 6 : 2}"><v>${serial}</v></c>`;
  }
  if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}"${style ? ` s="${style}"` : ""}><v>${v}</v></c>` : "";
  if (typeof v === "boolean") return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t>${v ? "Yes" : "No"}</t></is></c>`;
  const s = String(v);
  const st = style || (s.includes("\n") ? 5 : 0);
  return `<c r="${ref}" t="inlineStr"${st ? ` s="${st}"` : ""}><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
}

function sheetXml(sh: Sheet): string {
  const cols = sh.columns.map((c) => (typeof c === "string" ? { h: c } : c));
  const rows: string[] = [];
  let r = 0;
  if (sh.title) { r++; rows.push(`<row r="${r}" ht="22" customHeight="1">${cellXml(`A${r}`, sh.title, 3)}</row>`); }
  if (sh.subtitle) { r++; rows.push(`<row r="${r}">${cellXml(`A${r}`, sh.subtitle, 4)}</row>`); }
  if (sh.title || sh.subtitle) r++; // blank spacer row
  const headRow = ++r;
  rows.push(`<row r="${r}" ht="20" customHeight="1">${cols.map((c, i) => cellXml(`${colName(i)}${r}`, c.h, 1)).join("")}</row>`);
  for (const row of sh.rows) { r++; rows.push(`<row r="${r}">${row.map((v, i) => cellXml(`${colName(i)}${r}`, v)).join("")}</row>`); }
  if (sh.totals) { r++; rows.push(`<row r="${r}">${cols.map((_, i) => cellXml(`${colName(i)}${r}`, sh.totals![i], 7)).join("")}</row>`); }
  // column widths: given, or from the longest line in the column (capped)
  const widths = cols.map((c, i) => {
    if (c.w) return c.w;
    let m = c.h.length;
    for (const row of sh.rows) {
      const v = row[i];
      const len = v instanceof Date ? 17 : v == null ? 0 : Math.max(...String(typeof v === "boolean" ? "Yes" : v).split("\n").map((l) => l.length));
      if (len > m) m = len;
    }
    return Math.min(60, Math.max(8, m + 2));
  });
  const last = `${colName(Math.max(cols.length - 1, 0))}`;
  const lastDataRow = headRow + sh.rows.length;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headRow}" topLeftCell="A${headRow + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${headRow + 1}" sqref="A${headRow + 1}"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${rows.join("")}</sheetData>
${cols.length && sh.rows.length ? `<autoFilter ref="A${headRow}:${last}${lastDataRow}"/>` : ""}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

const safeName = (n: string, used: Set<string>) => {
  const base = (n.replace(/[\[\]:*?/\\]/g, " ").trim() || "Sheet").slice(0, 31);
  let name = base, k = 2;
  while (used.has(name.toLowerCase())) { const suf = ` (${k++})`; name = base.slice(0, 31 - suf.length) + suf; }
  used.add(name.toLowerCase());
  return name;
};

/* ---------- zip (deflate) ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files: [string, string][]): Buffer {
  const parts: Buffer[] = [], central: Buffer[] = [];
  let off = 0;
  const now = new Date(), dt = ((now.getFullYear() - 1980) << 25) | ((now.getMonth() + 1) << 21) | (now.getDate() << 16) | (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  for (const [name, text] of files) {
    const raw = Buffer.from(text, "utf8"), comp = deflateRawSync(raw), nb = Buffer.from(name, "utf8"), crc = crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(dt >>> 0, 10);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(dt >>> 0, 12);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, nb, comp); central.push(c, nb);
    off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}

export function xlsx(sheets: Sheet[]): Buffer {
  const used = new Set<string>();
  const list = (sheets.length ? sheets : [{ name: "Sheet1", columns: [], rows: [] }]).map((s) => ({ ...s, name: safeName(s.name, used) }));
  const files: [string, string][] = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${list.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${list.some((s) => s.rows.length && s.columns.length) ? `<definedNames>${list.map((s, i) => {
      if (!s.rows.length || !s.columns.length) return "";
      const head = (s.title ? 1 : 0) + (s.subtitle ? 1 : 0) + (s.title || s.subtitle ? 1 : 0) + 1;
      return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(s.name.replace(/'/g, "''"))}'!$A$${head}:$${colName(s.columns.length - 1)}$${head + s.rows.length}</definedName>`;
    }).join("")}</definedNames>` : ""}</workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ...list.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)] as [string, string]),
  ];
  return zip(files);
}

/** One sheet from plain records (the keys of the first record are the columns), e.g. the rows of a CSV export. */
export function recordsSheet(name: string, rows: Record<string, unknown>[], o: { title?: string; subtitle?: string } = {}): Sheet {
  const cols = rows.length ? Object.keys(rows[0]) : [];
  return { name, ...o, columns: cols, rows: rows.map((r) => cols.map((c) => { const v = r[c]; return v == null || typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v instanceof Date ? (v as Cell) : String(v); })) };
}

export const xlsxResponse = (name: string, sheets: Sheet[]) =>
  new Response(new Uint8Array(xlsx(sheets)), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });

/** ?format=xlsx on an export address */
export const wantsXlsx = (req: Request) => new URL(req.url).searchParams.get("format") === "xlsx";
