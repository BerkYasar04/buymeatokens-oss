import { safeEqual } from "@/lib/crypto";
import { scanReadmes, trackCreatorRepositories } from "@/lib/readme-integration";

export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  await trackCreatorRepositories();
  return Response.json(await scanReadmes());
}
