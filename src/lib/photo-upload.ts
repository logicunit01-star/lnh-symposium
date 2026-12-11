import { createHash } from "node:crypto";

/**
 * 11 Dec 2026: photographs uploaded by staff are kept in the database. Large phone photos are scaled down to at most
 * 600 x 600 px (JPEG) with @napi-rs/canvas, so a 4 MB upload is stored as roughly 60–120 KB.
 */
const TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_UPLOAD = 5 * 1024 * 1024;
const MAX_SIDE = 600;
const MAX_STORED = 1024 * 1024;

export type PhotoResult = { mime: string; data: string; version: string } | { error: "type" | "size" | "read" } | null;

export async function readPhoto(file: FormDataEntryValue | null): Promise<PhotoResult> {
  if (!file || typeof file !== "object" || !(file as File).size) return null;
  const f = file as File;
  if (!TYPES.includes(f.type)) return { error: "type" };
  if (f.size > MAX_UPLOAD) return { error: "size" };
  let buf: Buffer = Buffer.from(await f.arrayBuffer());
  let mime = f.type;
  try {
    const { loadImage, createCanvas } = await import("@napi-rs/canvas");
    const img = await loadImage(buf);
    const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    if (k < 1 || buf.length > 300 * 1024) {
      const c = createCanvas(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); // transparent PNGs get a white background
      ctx.drawImage(img, 0, 0, c.width, c.height);
      buf = await c.encode("jpeg", 85); mime = "image/jpeg";
    }
  } catch {
    // the file could not be decoded as a picture: keep it only if it is small and of an allowed type
    if (buf.length > MAX_STORED) return { error: "read" };
  }
  if (buf.length > MAX_STORED) return { error: "size" };
  return { mime, data: buf.toString("base64"), version: createHash("sha1").update(buf).digest("hex").slice(0, 10) };
}
