"use client";

import { FormMessage } from "@/components/form-message";
import { usePaymentForm, type PaymentFormEvents } from "@/components/use-payment-form";
import { SubmitButton } from "@/components/submit-button";
import { saveStripeKeyAction } from "../actions";

export function StripeKeyForm({ connected, submitLabel, onSaved, onActivity }: { connected: boolean; submitLabel?: string } & PaymentFormEvents) {
  const { state, action, formProps, inputProps, feedbackId } = usePaymentForm(saveStripeKeyAction, { onSaved, onActivity, clearOnSuccess: true, requiredMessage: "Enter your Stripe restricted key." });

  return (
    <form action={action} {...formProps} className="space-y-4">
      <div>
        <label htmlFor="key" className="label">
          {connected ? "Replace restricted key" : "Restricted key"}
        </label>
        <input
          id="key"
          {...inputProps}
          name="key"
          type="password"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="rk_test_… or rk_live_…"
          className="field font-mono"
        />
        <FormMessage state={state} id={feedbackId} className="mt-2" />
      </div>
      <SubmitButton pendingText="Checking with Stripe…">{submitLabel ?? "Verify & save"}</SubmitButton>
    </form>
  );
}
