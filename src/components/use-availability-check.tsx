import { useEffect, useState } from "react";
import { Message, MESSAGE_ACTION } from "./form-message";

export type Availability = { available: boolean; message: string };
/** The settled answer for one value: the server's verdict, or `failed` when the request or its answer was unusable. */
export type AvailabilityResult = { value: string; failed?: undefined } & Availability | { value: string; failed: true };

/** Runs one check; a rejected request or an answer that isn't {available, message} counts as a failure. */
export async function settleAvailability(
  check: (value: string) => Promise<Availability>,
  value: string,
): Promise<AvailabilityResult> {
  try {
    const result = await check(value);
    if (typeof result?.available !== "boolean" || typeof result.message !== "string") return { value, failed: true };
    return { value, available: result.available, message: result.message };
  } catch {
    return { value, failed: true };
  }
}

/** Checks `value` after a short pause while `enabled`; `retry` re-runs it for the same value. Answers for older values are dropped. */
export function useAvailabilityCheck(check: (value: string) => Promise<Availability>, value: string, enabled: boolean) {
  const [settled, setSettled] = useState<AvailabilityResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || !value) return;
    let live = true;
    const timer = setTimeout(() => {
      void settleAvailability(check, value).then((result) => live && setSettled(result));
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [check, enabled, value, attempt]);

  return {
    status: settled && settled.value === value ? settled : null,
    retry: () => {
      setSettled(null);
      setAttempt((n) => n + 1);
    },
  };
}

/** The line under a handle field: checking, the failure with Retry, or the verdict. Put it inside the field's aria-live region. */
export function AvailabilityLine({
  status,
  retry,
  inputId,
}: {
  status: AvailabilityResult | null;
  retry: () => void;
  inputId: string;
}) {
  if (!status) return <p className="text-[13px] leading-5 text-muted">Checking…</p>;
  if (status.failed) {
    return (
      <Message>
        Couldn&apos;t check availability.{" "}
        <button
          type="button"
          onClick={() => {
            document.getElementById(inputId)?.focus();
            retry();
          }}
          className={MESSAGE_ACTION}
        >
          Retry
        </button>
      </Message>
    );
  }
  return status.available ? <Message tone="success">It&apos;s available.</Message> : <Message>{status.message}</Message>;
}
