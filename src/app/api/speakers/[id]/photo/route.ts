import { eq } from "drizzle-orm";
import { db, schema as s } from "@/lib/db";

/** Speaker photograph uploaded in Admin → Speakers & committee (stored in the database so it always shows, on any host). */
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const [p] = await db.select({ mime: s.speakerPhotos.mime, data: s.speakerPhotos.data }).from(s.speakerPhotos).where(eq(s.speakerPhotos.speakerId, params.id));
  if (!p?.mime || !p.data) return new Response("Not found", { status: 404 });
  // the address carries ?v=<version>, so a new upload gets a new address and the photo can be cached for long
  return new Response(Buffer.from(p.data, "base64"), { headers: { "content-type": p.mime, "cache-control": "public, max-age=86400" } });
}
