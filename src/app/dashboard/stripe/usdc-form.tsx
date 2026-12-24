"use client";

import { FormMessage } from "@/components/form-message";
import { usePaymentForm, type PaymentFormEvents } from "@/components/use-payment-form";
import { SubmitButton } from "@/components/submit-button";
import { saveUsdcAddressAction } from "../actions";

export function UsdcAddressForm({ current, submitLabel, onSaved, onActivity }: { current: string | null; submitLabel?: string } & PaymentFormEvents) {
  const { state, action, formProps, inputProps, feedbackId } = usePaymentForm(saveUsdcAddressAction, { onSaved, onActivity, initialValue: current ?? "", requiredMessage: "Enter your wallet address on Base." });

  return (
    <form action={action} {...formProps} className="space-y-4">
      <div>
        <label htmlFor="address" className="label">
          {current ? "Change wallet address" : "Your wallet address on Base"}
        </label>
        <input
          id="address"
          {...inputProps}
          name="address"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="0x…"
          className="field font-mono"
        />
        <FormMessage state={state} id={feedbackId} className="mt-2" />
      </div>
      <SubmitButton pendingText="Saving…">{submitLabel ?? (current ? "Update address" : "Save & go live")}</SubmitButton>
    </form>
  );
}
