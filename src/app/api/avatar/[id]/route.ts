import { avatarType, readAvatar } from "@/lib/avatars";

// A photo can be deleted with its account, so no cache keeps it without asking again for long: a browser after a
// minute, the CDN after five (so most views never reach the database). The ETag makes asking cheap. A new
// photo shows at once either way, because its address carries a new version.
const CACHE = "public, max-age=60, s-maxage=300";

/** A creator's uploaded photo. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const avatar = await readAvatar(id);
  // Served as the type its bytes are, checked again here, and never as anything a browser would run.
  const type = avatar ? avatarType(avatar.bytes) : null;
  if (!avatar || !type) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const etag = `"${avatar.updatedAt}"`;
  const headers = {
    "Content-Type": type,
    "Cache-Control": CACHE,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
  // `includes`, not equality: the header may list several tags, or a weakened one (W/"…").
  if (req.headers.get("if-none-match")?.includes(etag)) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(avatar.bytes), { headers });
}
