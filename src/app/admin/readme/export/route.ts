import { isAdmin } from "@/lib/access";
import { integrationsCsv, listIntegrations, readmeFilter } from "@/lib/readme-integration";
import { getCurrentUser } from "@/lib/session";

export async function GET(req: Request) {
  if (!isAdmin(await getCurrentUser())) return new Response("Not found", { status: 404 });
  const filter = readmeFilter(new URL(req.url).searchParams.get("status"));
  // Stream all matching rows in bounded pages, independently of the UI pagination.
  let offset = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const rows = await listIntegrations(filter, 500, offset);
        const csv = integrationsCsv(rows);
        controller.enqueue(new TextEncoder().encode(offset ? csv.slice(csv.indexOf("\r\n") + 2) : csv));
        offset += rows.length;
        if (rows.length < 500) controller.close();
      } catch (error) { controller.error(error); }
    },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="buymeatokens-readme-integrations.csv"',
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
