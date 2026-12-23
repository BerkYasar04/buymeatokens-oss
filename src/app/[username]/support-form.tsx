"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { Message } from "@/components/form-message";
import { Glyph, PaymentMark } from "@/components/glyph";
import { ArrowUpRight } from "@/components/icons";
import { SupporterPaymentNotice } from "@/components/payment-notices";
import { SubmitButton } from "@/components/submit-button";
import { METHOD_CHOICE, bundleTile } from "@/components/support-controls";
import { formatUsd, shortName } from "@/lib/format";
import { MAX_SUPPORT_UNITS, SUPPORT_BUNDLES, TOKEN_PRICE_CENTS, parseCustomUnits, supportCents } from "@/lib/pricing";
import { reportVisit, visitContext } from "@/lib/visit-client";
import { startCheckout, startPaypal } from "./actions";
import { UsdcPay } from "./usdc-pay";

const MESSAGE_MAX = 280;

type Method = "card" | "paypal" | "usdc";
const LABELS: Record<Method, string> = { card: "Card", paypal: "PayPal", usdc: "USDC" };

export function SupportForm({
  username,
  displayName,
  avatarUrl,
  cardEnabled,
  paypalEnabled,
  usdcAddress,
  disabledReason,
  preview = false,
}: {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  cardEnabled: boolean;
  paypalEnabled: boolean;
  usdcAddress: string | null;
  disabledReason: string | null;
  /** The page editor's preview: everything works except paying. */
  preview?: boolean;
}) {
  const methods = (["card", "paypal", "usdc"] as const).filter((m) =>
    m === "card" ? cardEnabled : m === "paypal" ? paypalEnabled : Boolean(usdcAddress),
  );
  const [preset, setPreset] = useState<number>(SUPPORT_BUNDLES[0]);
  const [custom, setCustom] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [picked, setPicked] = useState<Method | null>(null);
  const method: Method = picked && methods.includes(picked) ? picked : (methods[0] ?? "card");

  const errorId = useId();
  // null while the custom field holds something that isn't a whole amount in range; nothing can be paid then.
  const units = custom ? parseCustomUnits(custom) : preset;
  const amountCents = supportCents(units ?? 0);
  const amountError = units === null;
  const supportLabel = units === null ? "Support" : `Support with ${formatUsd(amountCents)}`;
  const fieldId = useId();
  const methodName = useId();
  const firstName = shortName(displayName) || displayName;
  const showTabs = methods.length > 1 && !disabledReason;

  const hidden = (
    <>
      <input type="hidden" name="username" value={username} />
      <input type="hidden" name="units" value={units ?? ""} />
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="message" value={message} />
      <input type="hidden" name="visit_ref" defaultValue="" />
      <input type="hidden" name="visit_referrer" defaultValue="" />
    </>
  );
  // Pressing pay counts as starting support, and the payment remembers where the visit came from.
  const onPay = (e: FormEvent<HTMLFormElement>) => {
    const visit = visitContext();
    const fields = e.currentTarget.elements;
    (fields.namedItem("visit_ref") as HTMLInputElement).value = visit.ref;
    (fields.namedItem("visit_referrer") as HTMLInputElement).value = visit.referrer;
    reportVisit(username, "start");
  };
  const payClass = "btn-iris group mt-5 w-full py-4 text-[15px]";
  const arrow = <ArrowUpRight className="size-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />;

  return (
    <div className="card-inset rounded-[18px] border border-line bg-white shadow-[0_30px_70px_-40px_rgba(28,28,30,0.45)]">
      <div className="flex items-center gap-3.5">
        <Avatar name={displayName} url={avatarUrl} className="size-11 text-sm" />
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-semibold leading-tight tracking-[-0.035em]">
            Buy {firstName} some AI tokens
          </p>
          <p className="mt-0.5 text-xs text-muted">1M AI tokens = {formatUsd(TOKEN_PRICE_CENTS)}</p>
        </div>
      </div>

      <div role="group" aria-label="How many AI tokens" className="mt-6 grid grid-cols-4 gap-2">
        {SUPPORT_BUNDLES.map((n) => {
          const active = !custom && preset === n;
          return (
            <button
              key={n}
              type="button"
              data-units={n}
              aria-pressed={active}
              onClick={() => {
                setPreset(n);
                setCustom("");
              }}
              className={bundleTile("regular", active)}
            >
              <span className="font-display text-lg font-semibold leading-none tracking-[-0.04em] text-ink">{n}M</span>
              <span className={`mt-1 text-[11px] font-medium ${active ? "text-iris-ink" : "text-muted"}`}>
                {formatUsd(supportCents(n))}
              </span>
            </button>
          );
        })}
        <label className={`${bundleTile("regular", Boolean(custom))} cursor-text`}>
          <span className="flex items-baseline justify-center font-display text-lg font-semibold leading-none tracking-[-0.04em] max-[360px]:text-base">
            <input
              inputMode="numeric"
              aria-label="Custom amount in millions of AI tokens"
              placeholder="Other"
              value={custom}
              aria-invalid={amountError}
              aria-describedby={amountError ? errorId : undefined}
              onChange={(e) => setCustom(e.target.value)}
              style={{ width: custom ? `${custom.length + 0.2}ch` : "4.6ch" }}
              className="min-w-0 max-w-full bg-transparent text-center text-ink outline-none placeholder:font-sans placeholder:text-[13px] placeholder:font-semibold placeholder:tracking-normal placeholder:text-muted"
            />
            {custom && "M"}
          </span>
          {custom && !amountError && (
            <span className="mt-1 text-[11px] font-medium text-iris-ink">{formatUsd(amountCents)}</span>
          )}
        </label>
      </div>
      <div aria-live="polite">
        {amountError && (
          <Message id={errorId} className="mt-2">
            Enter whole dollars from {formatUsd(supportCents(1))} to {formatUsd(supportCents(MAX_SUPPORT_UNITS))}.
          </Message>
        )}
      </div>

      <div className="mt-5 space-y-2.5">
        <div>
          <label htmlFor={`${fieldId}name`} className="label">
            Your name
          </label>
          <input
            id={`${fieldId}name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            className="field"
          />
        </div>
        <div>
          <label htmlFor={`${fieldId}message`} className="label">
            Message
          </label>
          <textarea
            id={`${fieldId}message`}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={MESSAGE_MAX}
            rows={3}
            placeholder={`Say something nice to ${firstName}`}
            className="field resize-none placeholder:text-muted"
          />
          <span className="mt-1 block text-right text-[11px] tabular-nums text-muted">
            {message.length}/{MESSAGE_MAX}
          </span>
        </div>
      </div>

      {showTabs && (
        <div
          role="radiogroup"
          aria-label="Payment method"
          className="mt-5 grid gap-1 rounded-full bg-paper p-1"
          style={{ gridTemplateColumns: `repeat(${methods.length}, minmax(0, 1fr))` }}
        >
          {methods.map((m) => (
            <label
              key={m}
              className={`relative cursor-pointer ${METHOD_CHOICE} transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-iris ${
                method === m ? "bg-white text-ink shadow-[0_1px_3px_rgba(28,28,30,0.12)]" : "text-muted hover:text-ink"
              }`}
            >
              {/* Native radios: one Tab stop, arrows move and pick. `form` points at no form, so picking a method
                  in the page editor's preview never counts as a changed setting. */}
              <input
                type="radio"
                name={methodName}
                form="payment-method-unsubmitted"
                value={m}
                checked={method === m}
                onChange={() => setPicked(m)}
                className="sr-only"
              />
              {m === "card" ? <Glyph name="card" className="size-4" /> : <PaymentMark method={m} className="size-3.5" />}
              {LABELS[m]}
            </label>
          ))}
        </div>
      )}

      {preview && !disabledReason ? (
        <>
          <button type="button" disabled title="Payments are off in the preview" className={payClass}>
            {method === "paypal" && units !== null ? `Pay ${formatUsd(amountCents)} with PayPal` : supportLabel} {arrow}
          </button>
          <SecureNote>
            Straight to {firstName}&apos;s {method === "paypal" ? "PayPal" : method === "usdc" ? "wallet" : "Stripe"}.
          </SecureNote>
        </>
      ) : disabledReason ? (
        <>
          <button type="button" disabled className={payClass}>
            {supportLabel} {arrow}
          </button>
          <p className="mt-3 text-center text-[13px] font-medium text-ink/70">{disabledReason}</p>
        </>
      ) : method === "usdc" && usdcAddress ? (
        // Stays mounted at an invalid amount so a pasted hash and any result survive edits to the amount.
        <UsdcPay
          username={username}
          firstName={firstName}
          address={usdcAddress}
          amountCents={units === null ? null : amountCents}
          name={name}
          message={message}
        />
      ) : method === "paypal" ? (
        <form action={startPaypal} onSubmit={onPay}>
          {hidden}
          <SubmitButton pendingText="Opening PayPal…" disabled={amountError} className={payClass}>
            {units === null ? "Pay with PayPal" : `Pay ${formatUsd(amountCents)} with PayPal`} {arrow}
          </SubmitButton>
          <SecureNote>Straight to {firstName}&apos;s PayPal, by balance or card.</SecureNote>
        </form>
      ) : (
        <form action={startCheckout} onSubmit={onPay}>
          {hidden}
          <SubmitButton pendingText="Opening secure checkout…" disabled={amountError} className={payClass}>
            {supportLabel} {arrow}
          </SubmitButton>
          <SecureNote>Card payment, straight to {firstName}&apos;s Stripe.</SecureNote>
        </form>
      )}
    </div>
  );
}

/** Under the pay button: where the money goes, then the direct-payment notice for supporters. */
function SecureNote({ children }: { children: ReactNode }) {
  return (
    <>
      <p className="mt-3 text-balance text-center text-[13px] leading-relaxed text-muted">
        <Glyph name="lock" strokeWidth={2} className="mr-1 inline size-3.5 -translate-y-px align-middle text-ink" />
        <span className="font-semibold text-ink">0% platform fee.</span> {children}
      </p>
      <SupporterPaymentNotice className="mt-2" />
    </>
  );
}
