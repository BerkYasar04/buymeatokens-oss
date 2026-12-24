import { useState } from "react";
import type { ActionState } from "./form-message";

/**
 * A form's last answer from the server, hidden once the form is edited again (it may no longer be true) and shown
 * again with the next answer, so an old error never sits next to a new one. Put onInput on the form. The payment
 * forms do the same in use-payment-form.ts.
 */
export function useFreshAnswer(answer: ActionState): { answer: ActionState; onInput: () => void } {
  const [stale, setStale] = useState<ActionState | null>(null);
  return { answer: stale === answer ? {} : answer, onInput: () => setStale(answer) };
}
