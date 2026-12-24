import { num, query, str, type Row } from "./db";
import { UNREAD_REFUND } from "./donations";
import { RECOVERY_MS } from "./reconcile";

// The creator's payment history, on the Account page and in the CSV (payment-export.ts). Where a payment stands, going
// by what its provider has told us:
//
//   settled             confirmed, and all of it counts
//   partially_refunded  confirmed, then part of it went back; the rest counts
//   reversed            confirmed, then refunded or reversed; it no longer counts
//   unresolved          we stopped waiting without a final answer, so it may have been paid
//   pending             not confirmed yet: a checkout is open, or a USDC transfer is still being checked
//
// What we aren't told doesn't show: refunds and disputes in Stripe, and PayPal reversals that were canceled later.
//
// Only the first three are payments. Anyone can open a checkout and leave, or submit any transaction, so the rest is
// kept away from them. Unresolved ones are listed without the name that was typed, which was meant for a payment.
// Pending ones are only counted: the Privacy Policy promises supporters that creators see totals of who pressed a
// support button. A checkout its provider closed unpaid isn't in here at all.

export type HistoryMethod = "stripe" | "paypal" | "usdc";

export type ConfirmedPayment = {
  id: string;
  state: "settled" | "partially_refunded" | "reversed";
  method: HistoryMethod;
  /** When it was confirmed. */
  at: number;
  /** What the supporter sent, before any refund. */
  sentCents: number;
  /** What went back. Null when that isn't known, which only happens to a reversed payment (see STATE_COLUMNS). */
  refundedCents: number | null;
  supporterName: string;
};

export type UnresolvedPayment = {
  id: string;
  method: HistoryMethod;
  /** When the checkout was opened or the transfer submitted. */
  at: number;
  /** Null for a transfer: the network never told us. */
  cents: number | null;
};

export type PaymentHistory = {
  confirmed: ConfirmedPayment[];
  /** There are older ones than the list shows. */
  more: boolean;
  unresolved: UnresolvedPayment[];
  unresolvedTotal: number;
  pending: number;
};

export const CONFIRMED_SHOWN = 10;
export const UNRESOLVED_SHOWN = 5;

/**
 * Picks the `donations` rows that were confirmed at some point. `failed` alone doesn't say so: a checkout that couldn't
 * be opened is `failed` too. Only a payment that was confirmed and then taken back also has a paid_at.
 */
export const CONFIRMED_SQL = "(status = 'paid' OR (status = 'failed' AND paid_at IS NOT NULL))";

/**
 * What confirmedState() reads, for a query on `donations`. A reversal only changes the status, so how much went back
 * comes from the refunds we recorded. They may not say: before partial refunds were tracked any refund took the whole
 * payment off without recording its amount, and PayPal's message can be unreadable (UNREAD_REFUND).
 */
export const STATE_COLUMNS = `status, amount_cents, refunded_cents,
  (SELECT COALESCE(SUM(r.cents), 0) FROM paypal_refunds r WHERE r.parent_txn_id = donations.tx_hash
     AND r.applied_at IS NOT NULL AND r.refund_txn_id NOT LIKE '${UNREAD_REFUND}%') AS recorded_refunds`;

/** Where a confirmed `donations` row stands, what was sent and what went back. */
export function confirmedState(row: Row): Pick<ConfirmedPayment, "state" | "sentCents" | "refundedCents"> {
  const takenOff = num(row.refunded_cents) ?? 0;
  // A partial refund moves cents from one column to the other, so together they are always what was sent.
  const sentCents = (num(row.amount_cents) ?? 0) + takenOff;
  if (str(row.status) === "failed") {
    return { state: "reversed", sentCents, refundedCents: (num(row.recorded_refunds) ?? 0) >= sentCents ? sentCents : null };
  }
  return { state: takenOff > 0 ? "partially_refunded" : "settled", sentCents, refundedCents: takenOff };
}

/** The creator's newest live payments, and what isn't confirmed. Test-mode payments are left out, as in the CSV. */
export async function paymentHistory(creatorId: string, now = Date.now()): Promise<PaymentHistory> {
  const [confirmed, unresolved, pending] = await Promise.all([
    query(
      `SELECT id, method, supporter_name, COALESCE(paid_at, created_at) AS at, ${STATE_COLUMNS}
       FROM donations WHERE creator_id = ? AND stripe_mode = 'live' AND ${CONFIRMED_SQL}
       ORDER BY COALESCE(paid_at, created_at) DESC, id DESC LIMIT ?`,
      [creatorId, CONFIRMED_SHOWN + 1],
    ),
    // Stripe says when a checkout closed unpaid (stripe_closed_at), and the daily job keeps asking until RECOVERY_MS is
    // over. PayPal never says so: its unconfirmed checkouts just expire. For a USDC transfer, "Base never saw it"
    // ('pending') and "it is too old to count" ('too_old') are answers (usdc-payments.ts). Without that, anyone could
    // fill this list with made-up or old transactions.
    query(
      `SELECT id, method, cents, at, COUNT(*) OVER () AS total FROM (
         SELECT id, method, amount_cents AS cents, created_at AS at FROM donations
         WHERE creator_id = ? AND stripe_mode = 'live' AND status = 'expired'
           AND stripe_session_id IS NOT NULL AND stripe_closed_at IS NULL AND created_at >= ?
         UNION ALL
         SELECT id, 'usdc', amount_cents, created_at FROM usdc_payments
         WHERE creator_id = ? AND status = 'expired' AND tx_hash IS NOT NULL
           AND (reason IS NULL OR reason NOT IN ('pending', 'too_old'))
       ) AS unresolved ORDER BY at DESC, id DESC LIMIT ?`,
      [creatorId, now - RECOVERY_MS, creatorId, UNRESOLVED_SHOWN],
    ),
    query(
      `SELECT (SELECT COUNT(*) FROM donations WHERE creator_id = ? AND stripe_mode = 'live' AND status = 'pending')
         + (SELECT COUNT(*) FROM usdc_payments WHERE creator_id = ? AND status IN ('sent', 'verifying')
              AND tx_hash IS NOT NULL AND reason IS DISTINCT FROM 'too_old') AS total`,
      [creatorId, creatorId],
    ),
  ]);
  return {
    confirmed: confirmed.rows.slice(0, CONFIRMED_SHOWN).map((r) => ({
      id: String(r.id),
      ...confirmedState(r),
      method: String(r.method) as HistoryMethod,
      at: num(r.at) ?? 0,
      supporterName: (str(r.supporter_name) ?? "").trim(),
    })),
    more: confirmed.rows.length > CONFIRMED_SHOWN,
    unresolved: unresolved.rows.map((r) => ({
      id: String(r.id),
      method: String(r.method) as HistoryMethod,
      at: num(r.at) ?? 0,
      cents: num(r.cents),
    })),
    unresolvedTotal: num(unresolved.rows[0]?.total) ?? 0,
    pending: num(pending.rows[0]?.total) ?? 0,
  };
}
