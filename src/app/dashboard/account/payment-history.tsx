import type { ReactNode } from "react";
import { formatDate, formatUsd } from "@/lib/format";
import type { ConfirmedPayment, HistoryMethod, PaymentHistory as History, UnconfirmedPayment } from "@/lib/payment-history";

const METHOD: Record<HistoryMethod, string> = { stripe: "Stripe", paypal: "PayPal", usdc: "USDC on Base" };

const STATE: Record<ConfirmedPayment["state"] | UnconfirmedPayment["state"], { label: string; color: string }> = {
  settled: { label: "Settled", color: "text-muted" },
  partially_refunded: { label: "Partially refunded", color: "text-iris-ink" },
  reversed: { label: "Reversed", color: "text-red-700" },
  pending: { label: "Pending", color: "text-muted" },
  unresolved: { label: "Unresolved", color: "text-iris-ink" },
};

function Entry({ title, detail, amount, state }: { title: string; detail: string; amount: ReactNode; state: keyof typeof STATE }) {
  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="font-semibold text-ink [overflow-wrap:anywhere]">{title}</p>
        <p className="mt-0.5 text-sm leading-snug text-muted">{detail}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-semibold tabular-nums text-ink">{amount}</p>
        <p className={`mt-0.5 text-sm leading-snug ${STATE[state].color}`}>{STATE[state].label}</p>
      </div>
    </li>
  );
}

function Confirmed({ payment }: { payment: ConfirmedPayment }) {
  const { state, sentCents, refundedCents } = payment;
  const detail = [formatDate(payment.at), METHOD[payment.method]];
  if (state === "partially_refunded") detail.push(`${formatUsd(refundedCents)} of ${formatUsd(sentCents)} refunded`);
  return (
    <Entry
      title={payment.supporterName || "Someone"}
      detail={detail.join(" · ")}
      // What still counts, as everywhere else on the dashboard. A reversed payment counts for nothing.
      amount={state === "reversed" ? <s className="font-normal text-muted">{formatUsd(sentCents)}</s> : formatUsd(sentCents - refundedCents)}
      state={state}
    />
  );
}

/** The newest payments with where each one stands, and apart from them what no provider has confirmed. */
export function PaymentHistory({ history }: { history: History }) {
  const { confirmed, more, unconfirmed, unconfirmedTotal } = history;
  const hidden = unconfirmedTotal - unconfirmed.length;
  return (
    <div className="card px-4 py-1 sm:px-5">
      {confirmed.length === 0 ? (
        <p className="py-3">No confirmed payments yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {confirmed.map((payment) => (
            <Confirmed key={payment.id} payment={payment} />
          ))}
        </ul>
      )}
      {more && <p className="border-t border-line py-3">These are the latest {confirmed.length}. The file has all of them.</p>}
      {unconfirmed.length > 0 && (
        <div className="border-t border-line pt-4">
          <h3 className="font-semibold text-ink">Not confirmed</h3>
          <p className="mt-1">
            These don&apos;t count. Most are checkouts nobody finished.
            {unconfirmed.some((payment) => payment.state === "unresolved") &&
              " An unresolved one may have been paid, so look for it in your own account."}
          </p>
          <ul className="mt-1 divide-y divide-line">
            {unconfirmed.map((payment) => (
              <Entry
                key={payment.id}
                title={payment.method === "usdc" ? "USDC transfer" : `${METHOD[payment.method]} checkout`}
                detail={formatDate(payment.at)}
                amount={payment.cents === null ? <span className="font-normal text-muted">Amount unknown</span> : formatUsd(payment.cents)}
                state={payment.state}
              />
            ))}
          </ul>
          {hidden > 0 && <p className="border-t border-line py-3">And {hidden.toLocaleString("en-US")} more.</p>}
        </div>
      )}
    </div>
  );
}
