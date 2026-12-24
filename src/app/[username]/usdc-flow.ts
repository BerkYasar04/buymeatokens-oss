import type { UsdcResult } from "./actions";

/** A wallet prompt can only be refused once; its message is what the supporter sees. */
export function walletError(error: unknown): string {
  return (error as { code?: number }).code === 4001
    ? "You cancelled the payment in your wallet."
    : `Your wallet couldn't send it: ${(error as { message?: string }).message ?? "unknown error"}`;
}

/** What a creator's wallet flow has in this browser tab: a transfer being sent, or the hash of one already sent. */
export type Pending = { sending: Promise<string> | null; hash: string };

export const IDLE: Pending = { sending: null, hash: "" };
const pending = new Map<string, Pending>();
const listeners = new Set<() => void>();

// Module-level on purpose: switching payment tabs unmounts the form, but the wallet request and its hash live on.
export const getPending = (key: string): Pending => pending.get(key) ?? IDLE;

export function subscribePending(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function setPending(key: string, next: Pending) {
  if (next === IDLE) pending.delete(key);
  else pending.set(key, next);
  listeners.forEach((listener) => listener());
}

/** The way back to a fresh payment. Not while the wallet is still answering: that transfer may yet go through. */
export function forgetPending(key: string) {
  if (!getPending(key).sending) setPending(key, IDLE);
}

/**
 * The main button of the wallet flow. With no transaction hash it asks the wallet to send, once per creator: a press
 * while that request is still open waits for it instead of sending again. Once there is a hash it only checks that
 * same hash, so a transfer that is still waiting for confirmation can never be sent twice. The hash is kept until the
 * check succeeds, and is never kept for a transfer the wallet refused.
 */
export async function payOrCheck(
  key: string,
  io: { send(): Promise<string>; check(hash: string): Promise<UsdcResult> },
): Promise<UsdcResult & { hash?: string }> {
  let entry = getPending(key);
  if (!entry.hash && !entry.sending) {
    const sending = io.send();
    setPending(key, { sending, hash: "" });
    // Registered first, so every waiter sees the settled state. Runs even if the form that started it is gone.
    sending.then(
      (hash) => setPending(key, { sending: null, hash }),
      () => setPending(key, IDLE),
    );
    entry = getPending(key);
  }
  let txHash = entry.hash;
  if (!txHash) {
    try {
      txHash = await (entry.sending as Promise<string>);
    } catch (error) {
      return { ok: false, message: walletError(error) };
    }
  }
  const res = await io.check(txHash);
  // A late answer about an older transfer must not clear a newer one that has since taken its place.
  if (res.ok && getPending(key).hash === txHash) setPending(key, IDLE);
  return { ...res, hash: txHash };
}
