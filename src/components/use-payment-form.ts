"use client";

import { useActionState, useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { ActionState } from "./form-message";

export type PaymentFormEvents = { onSaved?: () => void; onActivity?: () => void };

/** Shared payment-field validation and feedback. The server remains responsible for accepting each change. */
export function usePaymentForm(action: (previous: ActionState, data: FormData) => Promise<ActionState>, options: PaymentFormEvents & { requiredMessage: string; initialValue?: string; clearOnSuccess?: boolean }) {
  const [result, submit, pending] = useActionState<ActionState, FormData>(action, {});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  const [value, setValue] = useState(options.initialValue ?? "");
  const form = useRef<HTMLFormElement>(null);
  const callbacks = useRef(options);
  callbacks.current = options;
  const feedbackId = useId();

  useEffect(() => {
    setEdited(false);
    if (result.message && !result.error) {
      if (callbacks.current.clearOnSuccess) setValue("");
      callbacks.current.onSaved?.();
    }
    if (result.error) form.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  }, [result]);

  const state: ActionState = validationError ? { error: validationError } : edited ? {} : result;
  return {
    action: submit,
    state,
    feedbackId,
    inputProps: { value, onChange: (event: ChangeEvent<HTMLInputElement>) => setValue(event.target.value), "aria-invalid": Boolean(state.error) || undefined, "aria-describedby": state.error || state.message ? feedbackId : undefined },
    formProps: {
      ref: form,
      noValidate: true,
      onInput: () => {
        setValidationError(null);
        setEdited(true);
        callbacks.current.onActivity?.();
      },
      onFocus: () => callbacks.current.onActivity?.(),
      onPointerDown: () => callbacks.current.onActivity?.(),
      onSubmit: (event: FormEvent<HTMLFormElement>) => {
        callbacks.current.onActivity?.();
        setValidationError(null);
        if (!event.currentTarget.checkValidity()) event.preventDefault();
      },
      onInvalid: (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const input = event.target as HTMLInputElement;
        setValidationError(input.validity.valueMissing ? callbacks.current.requiredMessage : "Enter a valid email address, like you@example.com.");
        input.focus({ preventScroll: true });
      },
    },
  };
}
