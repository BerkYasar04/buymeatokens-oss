import { handleInteraction } from "@/lib/discord-roles";

/** Saving the private reply's token runs after the answer; this leaves room for a cold database connection. */
export const maxDuration = 15;

/** The Discord app's Interactions Endpoint URL: clicks on the role message's button arrive here. */
export async function POST(req: Request) {
  return handleInteraction(req);
}
