import { num, query, str, type Row } from "./db";
import { RECOVERY_MS } from "./reconcile";

// The creator's payment history, on the Account page and in the CSV (payment-export.ts). Every entry says where the
// payment stands, going by the last thing its provider told us:
//
//   settled             confirmed, and all of it counts
//   partially_refunded  confirmed, then part of it went back; the rest counts
//   reversed            confirmed, then refunded or reversed in full; it no longer counts
//   pending             not confirmed yet: a checkout is open, or a USDC transfer is still being checked
//   unresolved          we stopped waiting without a final answer, so it may have been paid
//
// Only the first three are payments. Anyone can open a checkout and leave, or submit a made-up transaction, so the
// other two are listed apart, where they can't push a payment off the list, and without the name that was typed: it
// was meant for a payment. A checkout its provider closed unpaid isn't listed.

export type HistoryMethod = "stripe" | "paypal" | "usdc";

export type ConfirmedPayment = {
  id: string;
  state: "settled" | "partially_refunded" | "reversed";
  method: HistoryMethod;
  /** When it was confirmed. */
  at: number;
  /** What the supporter sent, before any refund. */
  sentCents: number;
  /** What went back. */
  refundedCents: number;
  supporterName: string;
};

export type UnconfirmedPayment = {
  id: string;
  state: "pending" | "unresolved";
  method: HistoryMethod;
  /** When the checkout was opened or the transfer submitted. */
  at: number;
  /** Null for a transfer the network hasn't told us about yet. */
  cents: number | null;
};

export type PaymentHistory = {
  confirmed: ConfirmedPayment[];
  /** There are older ones than the list shows. */
  more: boolean;
  unconfirmed: UnconfirmedPayment[];
  unconfirmedTotal: number;
};

export const CONFIRMED_SHOWN = 10;
export const UNCONFIRMED_SHOWN = 5;

/**
 * Picks the `donations` rows that were confirmed at some point. `failed` alone doesn't say so: a checkout that couldn't
 * be opened is `failed` too. Only a payment that was confirmed and then taken back also has a paid_at.
 */
export const CONFIRMED_SQL = "(status = 'paid' OR (status = 'failed' AND paid_at IS NOT NULL))";

/** Where a confirmed `donations` row stands, what was sent and what went back. */
export function confirmedState(row: Row): Pick<ConfirmedPayment, "state" | "sentCents" | "refundedCents"> {
  const refundedCents = num(row.refunded_cents) ?? 0;
  // A partial refund moves cents from one column to the other, so together they are always what was sent. A full
  // reversal leaves both as they were and only changes the status.
  const sentCents = (num(row.amount_cents) ?? 0) + refundedCents;
  if (str(row.status) === "failed") return { state: "reversed", sentCents, refundedCents: sentCents };
  return { state: refundedCents > 0 ? "partially_refunded" : "settled", sentCents, refundedCents };
}

/** The creator's newest live payments, and what is still open. Test-mode payments are left out, as in the CSV. */
export async function paymentHistory(creatorId: string, now = Date.now()): Promise<PaymentHistory> {
  const [confirmed, open] = await Promise.all([
    query(
      `SELECT id, method, status, amount_cents, refunded_cents, supporter_name, COALESCE(paid_at, created_at) AS at
       FROM donations WHERE creator_id = ? AND stripe_mode = 'live' AND ${CONFIRMED_SQL}
       ORDER BY COALESCE(paid_at, created_at) DESC, id DESC LIMIT ?`,
      [creatorId, CONFIRMED_SHOWN + 1],
    ),
    // PayPal never says that a checkout was abandoned, so an unconfirmed one just leaves the list when it expires.
    // Stripe does (stripe_closed_at), and the daily job keeps asking until RECOVERY_MS is over. A hash that Base had
    // still never seen after three days (reason 'pending', usdc-payments.ts) was no transfer, so it leaves the list too.
    query(
      `SELECT id, method, state, cents, at, COUNT(*) OVER () AS total FROM (
         SELECT id, method, amount_cents AS cents, created_at AS at,
           CASE WHEN status = 'pending' THEN 'pending' ELSE 'unresolved' END AS state
         FROM donations
         WHERE creator_id = ? AND stripe_mode = 'live' AND (status = 'pending'
           OR (status = 'expired' AND stripe_session_id IS NOT NULL AND stripe_closed_at IS NULL AND created_at >= ?))
         UNION ALL
         SELECT id, 'usdc', amount_cents, created_at, CASE WHEN status = 'expired' THEN 'unresolved' ELSE 'pending' END
         FROM usdc_payments
         WHERE creator_id = ? AND tx_hash IS NOT NULL
           AND (status IN ('sent', 'verifying') OR (status = 'expired' AND reason IS DISTINCT FROM 'pending'))
       ) AS unconfirmed
       ORDER BY (state = 'unresolved') DESC, at DESC, id DESC LIMIT ?`,
      [creatorId, now - RECOVERY_MS, creatorId, UNCONFIRMED_SHOWN],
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
    unconfirmed: open.rows.map((r) => ({
      id: String(r.id),
      state: String(r.state) as UnconfirmedPayment["state"],
      method: String(r.method) as HistoryMethod,
      at: num(r.at) ?? 0,
      cents: num(r.cents),
    })),
    unconfirmedTotal: num(open.rows[0]?.total) ?? 0,
  };
}
