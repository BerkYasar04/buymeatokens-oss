import type { NextRequest } from "next/server";
import { startDiscordVerification } from "@/lib/discord-roles";

/** Deleting the private reply in Discord runs 10 seconds after the redirect. */
export const maxDuration = 30;

/** The link in Discord's private reply: on to GitHub, then back through the login callback. */
export function GET(req: NextRequest) {
  return startDiscordVerification(req);
}
