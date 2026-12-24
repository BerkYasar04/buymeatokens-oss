// What support costs. Every page uses the same rate, 1M AI tokens = $1, so supporters choose an amount of tokens and
// tokens read as dollars everywhere: on pages, badges, goals and the leaderboard. Creators don't set a price.
// (users.unit_price_cents is left in the schema from when they did, and nothing reads it.)

/** Cents per 1M AI tokens. */
export const TOKEN_PRICE_CENTS = 100;

/** The amounts on a creator's page, in millions of tokens; the first is picked to start with. */
export const SUPPORT_BUNDLES = [5, 10, 25] as const;

/** The most one support can be, in millions of tokens (so $500). Checked again on the server. */
export const MAX_SUPPORT_UNITS = 500;

/** What `units` million tokens cost, in cents. */
export function supportCents(units: number): number {
  return units * TOKEN_PRICE_CENTS;
}

/** A typed custom amount as whole units (1 to the maximum), or null when it isn't one. Never rounds or caps. */
export function parseCustomUnits(input: string): number | null {
  const text = input.trim();
  if (!/^\d+$/.test(text)) return null;
  const units = Number(text);
  return units >= 1 && units <= MAX_SUPPORT_UNITS ? units : null;
}

/** Tokens, in millions, for an amount paid. At least 1M, since payments under $1 aren't counted. */
export function unitsForCents(cents: number): number {
  return Math.max(1, Math.round(cents / TOKEN_PRICE_CENTS));
}

/**
 * Tokens to credit for a confirmed payment: the amount the supporter picked when the payment is exactly what we asked
 * for (so a checkout opened under an older rate keeps its tokens), otherwise the tokens the paid amount is worth.
 */
export function creditedUnits(paidCents: number, asked?: { units: number; amountCents: number } | null): number {
  if (asked && asked.units > 0 && asked.amountCents === paidCents) return asked.units;
  return unitsForCents(paidCents);
}
