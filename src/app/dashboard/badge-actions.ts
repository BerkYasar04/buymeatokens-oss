"use server";

import { recordBadgeCopy, type BadgeCopyKind } from "@/lib/creator-activity";
import { requireCreator } from "@/lib/session";

export async function trackBadgeCopy(style: BadgeCopyKind): Promise<void> {
  if (style !== "button" && style !== "compact" && style !== "wall") return;
  const user = await requireCreator();
  await recordBadgeCopy(user.id, style);
}
