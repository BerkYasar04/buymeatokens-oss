import { decrypt } from "./crypto";
import { reportError } from "./ops";
import {
  expireStale,
  listExpiredUnconfirmed,
  listPending,
  markPaid,
  markStripeChecked,
  markStripeClosed,
  type Donation,
} from "./donations";
import { retrieveCheckoutSession } from "./stripe";
import { getUserById, type User } from "./users";

const WINDOW_MS = 48 * 60 * 60 * 1000;
/** How far back the daily pass still asks about checkouts that expired unconfirmed, and how often each. */
export const RECOVERY_MS = 30 * 24 * 60 * 60 * 1000;
const RECHECK_MS = 23 * 60 * 60 * 1000;

/** Asks Stripe (with the creator's key) whether a pending, or expired but unconfirmed, donation was paid. */
export async function syncDonation(
  donation: Donation,
  creator: User,
  signal?: AbortSignal,
): Promise<Donation["status"]> {
  if ((donation.status !== "pending" && donation.status !== "expired") || !donation.stripeSessionId) return donation.status;
  // Before anything can fail, so one that keeps failing waits its turn instead of blocking the others.
  if (donation.status === "expired") await markStripeChecked(donation.id);
  // A different key/mode can't see this session; it will expire on its own.
  if (!creator.stripeKeyEnc || creator.stripeMode !== donation.stripeMode) return donation.status;

  const session = await retrieveCheckoutSession(decrypt(creator.stripeKeyEnc), donation.stripeSessionId, signal);
  if (session.metadata?.donation_id !== donation.id) return donation.status;

  if (session.payment_status === "paid") {
    await markPaid(donation.id);
    return "paid";
  }
  if (session.status === "expired") {
    await markStripeClosed(donation.id);
    return "expired";
  }
  return donation.status;
}

/**
 * Checks a creator's pending Stripe donations one by one until `signal` aborts (the caller's time budget).
 * Whatever is left stays pending for the next call or the daily cron.
 */
export async function syncCreator(creator: User, signal: AbortSignal, limit = 20) {
  await expireStale(Date.now() - WINDOW_MS);
  const pending = await listPending(creator.id, Date.now() - WINDOW_MS, limit);
  for (const donation of pending) {
    if (signal.aborted) return;
    try {
      await syncDonation(donation, creator, signal);
    } catch (error) {
      if (signal.aborted) return; // out of budget, not a Stripe problem
      await reportError("[reconcile]", donation.id, error);
    }
  }
}

/** The cron pass over every creator, stopped by `signal` so the USDC re-check after it still gets time. */
export async function syncAll(signal: AbortSignal, limit = 200) {
  await expireStale(Date.now() - WINDOW_MS);
  const pending = [
    ...(await listPending(null, Date.now() - WINDOW_MS, limit)),
    ...(await listExpiredUnconfirmed(Date.now() - RECOVERY_MS, Date.now() - RECHECK_MS, limit)),
  ];
  const creators = new Map<string, User | null>();
  let paid = 0;
  for (const donation of pending) {
    if (signal.aborted) break;
    if (!creators.has(donation.creatorId)) creators.set(donation.creatorId, await getUserById(donation.creatorId));
    const creator = creators.get(donation.creatorId);
    if (!creator) continue;
    try {
      if ((await syncDonation(donation, creator, signal)) === "paid") paid++;
    } catch (error) {
      if (signal.aborted) break; // out of budget, not a Stripe problem
      await reportError("[reconcile]", donation.id, error);
    }
  }
  return { checked: pending.length, paid };
}
