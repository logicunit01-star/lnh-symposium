import "server-only";

/**
 * 4 Dec 2026 (LNH): the flyer as a JPG as well as a PDF. The PDF that is already generated is drawn onto a canvas with pdf.js
 * (Apache-2.0) and @napi-rs/canvas (MIT, prebuilt binaries, no system packages), so the JPG always matches the PDF exactly.
 * A4 at 300 dpi (2480 px wide), white background, JPEG quality 90 (about 1 MB).
 */
let lib: Promise<{ pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs"); createCanvas: typeof import("@napi-rs/canvas").createCanvas }> | null = null;
const load = () => (lib ??= (async () => {
  const [pdfjs, worker, canvas] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.mjs"), import("@napi-rs/canvas")]);
  // run the pdf.js worker code in this process (no separate worker file to locate at run time)
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
  return { pdfjs, createCanvas: canvas.createCanvas };
})().catch((e) => { lib = null; throw e; }));

export async function pdfToJpg(pdf: Uint8Array, widthPx = 2480, quality = 90): Promise<Buffer> {
  const { pdfjs, createCanvas } = await load();
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf), disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale: widthPx / page.getViewport({ scale: 1 }).width });
    const c = createCanvas(Math.round(vp.width), Math.round(vp.height));
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx as never, canvas: c as never, viewport: vp }).promise;
    return await c.encode("jpeg", quality);
  } finally { await task.destroy().catch(() => {}); }
}

/** The flyer response: the PDF, or with ?format=jpg the JPG (downloaded) */
export async function flyerResponse(req: Request, pdf: Uint8Array, name: string, headers: Record<string, string> = {}) {
  if (new URL(req.url).searchParams.get("format") === "jpg") {
    const jpg = await pdfToJpg(pdf);
    return new Response(new Uint8Array(jpg), { headers: { ...headers, "content-type": "image/jpeg", "content-disposition": `attachment; filename="${name}-flyer.jpg"`, "cache-control": "no-store" } });
  }
  return new Response(Buffer.from(pdf), { headers: { ...headers, "content-type": "application/pdf", "content-disposition": `inline; filename="${name}-flyer.pdf"`, "cache-control": "no-store" } });
}
