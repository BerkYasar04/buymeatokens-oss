import { safeEqual } from "@/lib/crypto";
import { processCreatorEmails } from "@/lib/creator-emails";
import { processOpsAlerts, recordOpsEvent, reportError } from "@/lib/ops";
import { processDiscordNotifications } from "@/lib/discord-notifications";
import { processSupportEmails } from "@/lib/support-emails";
import { processWebhooks } from "@/lib/webhook-delivery";
import { processCreatorReadmeChecks } from "@/lib/creator-readme-checks";

export const maxDuration = 60;

/**
 * Called every minute by Supabase pg_cron; separate secret from the payments job.
 * Independent jobs so one failing doesn't stop the others: creator setup emails, support emails to
 * creators (src/lib/support-emails.ts), signed webhooks to creators' endpoints (src/lib/webhook-delivery.ts, with a
 * time budget so it can't starve the emails), the same news in the creator's Discord (src/lib/discord-notifications.ts,
 * with its own time budget), automatic README adoption checks and alerts to the operator (src/lib/ops.ts). Alerts go last, so a problem
 * in the first jobs is mailed in the same minute.
 */
export async function POST(req: Request) {
  const startedAt = Date.now();
  const secret = process.env.EMAIL_CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const run = async <T,>(tag: string, job: () => Promise<T>): Promise<T | { error: true }> => {
    try {
      return await job();
    } catch (error) {
      await reportError(tag, error);
      return { error: true };
    }
  };
  // Start independently so a busy email/webhook tick cannot starve signup checks. The worker has its own budget.
  const readmeJob = run("[cron] README checks", () => processCreatorReadmeChecks(startedAt + 8000));
  const creator = await run("[cron] creator emails", () => processCreatorEmails());
  const failed = "failed" in creator ? Number(creator.failed ?? 0) : 0;
  if (failed > 0) await recordOpsEvent("[email] creator email not sent", [`${failed} failed this tick`]);
  const support = await run("[cron] support emails", () => processSupportEmails());
  const webhooks = await run("[cron] webhooks", () => processWebhooks());
  // Never starts a creator after 45s into the tick or 15s into its own turn, so the alerts below still run.
  const discord = await run("[cron] discord", () => processDiscordNotifications(Date.now(), Math.min(Date.now() + 15_000, startedAt + 45_000)));
  const readme = await readmeJob;
  const alerts = await run("[cron] alert emails", () => processOpsAlerts());
  return Response.json({ ...creator, support, webhooks, discord, readme, alerts }, { headers: { "Cache-Control": "no-store" } });
}
