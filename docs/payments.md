# Payments

There are three ways to support a creator. All of them pay the creator directly; buymeatokens never holds the money.
Provider and network fees still apply.

## Stripe

- The creator creates a **restricted key** (`rk_live_…` / `rk_test_…`) with only **Checkout Sessions: Write**.
  We reject publishable (`pk_`) and secret (`sk_`) keys.
- The key is stored encrypted with AES-256-GCM (`ENCRYPTION_KEY`) and is used only to create and read Checkout
  Sessions.
- **No webhooks.** We confirm payments by asking Stripe about pending sessions from three places: the thank-you
  page, the creator dashboard and the daily `/api/cron/reconcile` job.
- A checkout still pending after 48 hours is marked `expired` by age. Until Stripe itself says it expired, the daily job
  asks about it again (at most once a day, for 30 days), and so does the thank-you page, so a payment made while
  confirmation was interrupted is still counted, dated at its checkout.
- **Refunds and disputes on card payments aren't recorded.** The restricted key can't read them; the payment keeps
  counting.
- Test-mode payments show on the creator's own dashboard and badge while their key is a test key (the badge says
  "Test"), and never mix with live ones.

## PayPal

- The creator enters their PayPal email (`users.paypal_email`). Supporters are sent to PayPal's classic
  "Buy Now" link (`cmd=_xclick`), so the money goes straight to the creator and no platform PayPal account is needed.
- The link carries a `notify_url`. PayPal posts an IPN to `/api/paypal/ipn`, and we post the message back with
  `_notify-validate`. A payment counts only if PayPal confirms it **and** the receiver email and USD amount match.
- Refunds and reversals arrive as IPNs too. The refunded amount comes off the support (`amount_cents`, with tokens in
  proportion; `refunded_cents` keeps what was taken off), and the support stops counting once nothing is left. Each
  refund counts once, also when it arrives before its payment. A refund whose amount can't be read removes the whole
  support.
- A reversal that PayPal later cancels (`Canceled_Reversal`) isn't restored.
- PayPal considers this method legacy. If it's shut down, moving to the Orders API needs a platform PayPal account.

## USDC on Base (experimental)

- The creator enters a wallet address (`users.usdc_address`). The supporter pays with a browser wallet in one
  click, or sends USDC manually and pastes the transaction hash.
- The server reads the receipt from a Base RPC (`BASE_RPC_URL` is optional) and adds up the official USDC
  contract's `Transfer` logs to the creator's address. Only transfers from the last three days are accepted, and
  each transaction hash can be recorded once.
- Submitting a hash first writes a **payment record** (`usdc_payments`): creator, wallet address, network, expiry
  (three days, the same window as above), and a status of `sent`, `verifying`, `confirmed`, `failed` or `expired` (or `pending` for a record created before the transfer).
  Only one request at a time can move a record to `verifying`, so two requests never check the same record at the
  same moment. (The polling loop does check again after a `pending` result or an RPC error.) The unique
  `donations.tx_hash` is what prevents counting a transfer twice; a transaction that pays two creators' wallets can
  be counted for only one of them, whoever is confirmed first, as before; the other page's record is closed as
  `failed` (`claimed_elsewhere`) instead of showing as confirmed. An RPC error or a not-yet-mined
  transaction puts the record back to `sent`; the supporter can submit the same hash again, and the daily
  `/api/cron/reconcile` job re-checks open records too. A `verifying` record that nobody finished (the process died)
  is taken over after two minutes, and the process that lost it can no longer change it. A record that failed
  against an older wallet address is reopened when the same hash is submitted after the creator fixed the address.
  Records are per creator and hash, so submitting someone else's public hash on another creator's page can't block
  the payment on the right page. The background pass takes hashes the network has never seen last, then the least
  recently checked first, runs after the Stripe pass with about 20 seconds at most, and carries on past a record that
  throws. An amount too large for the `amount_cents` column is closed as `failed` (`too_large`). Failed and expired records, which hold a supporter's name and message, are deleted after 30 days;
  confirmed records are kept.

For PayPal and USDC the amount that counts is what actually arrived, not what the supporter picked on the page:
payments under $1 aren't counted, and the token count is the amount at 1M AI tokens per dollar (the same on every
page, `src/lib/pricing.ts`), rounded, with a minimum of 1M. A PayPal payment of exactly what its checkout asked for
keeps the amount the supporter picked.

### Known limitations

This is an MVP. These limitations are known and documented, and are tracked on the roadmap:

- **The sender isn't verified.** We don't ask for a wallet signature, so someone who finds another person's
  unrecorded transfer could claim it under their own name. A transaction hash alone must not be used as proof of
  identity or for perks such as supporter roles.
- **Upfront records are not connected to the support page yet.** `createUsdcPayment` (`src/lib/usdc-payments.ts`)
  creates a `pending` record with the expected amount and an expiry before any hash exists. The support page still
  calls `openUsdcPayment` after hash submission. Calling `createUsdcPayment` before the transfer and attaching the
  submitted hash to that same record remain follow-ups in [#17](https://github.com/Renanuya/buymeatokens-oss/issues/17).
  For a record created from a submitted hash, the expected amount isn't known up front: the
  record stores what the chain reports. An RPC error no longer loses the submission (see above), but re-checks run
  once a day plus whenever the supporter retries. If a payment doesn't show up, re-check the same hash; don't pay
  again.
- **Finality isn't tracked.** A successful receipt is treated as final. There is no later reconciliation for
  `safe` / `finalized` blocks or reorgs.
- **Wallet support is basic.** Automatic payment relies on `window.ethereum`. Mobile wallets and wallet error
  handling need a fuller flow.

The remaining work in #17 also includes a one-time wallet signature tied to the payment record, a written finality
policy, and better wallet UX. The library support for upfront records does not complete the issue.

References: [Circle USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses),
[Base transaction finality](https://docs.base.org/base-chain/network-information/transaction-finality).

## Payment history

*Dashboard → Account* lists the creator's latest live payments with where each one stands, going by what its provider
has told us (`src/lib/payment-history.ts`). No state is stored; it follows from the data:

| State | Meaning | In the data |
|---|---|---|
| Settled | Confirmed, and all of it counts | `paid` |
| Partially refunded | Confirmed, then PayPal reported that part of it went back. The rest counts | `paid` with `refunded_cents` |
| Reversed | Confirmed, then refunded or reversed. It no longer counts | `failed` with a `paid_at` |
| Unresolved | We stopped waiting without a final answer, so it may have been paid | `expired` without `stripe_closed_at`, for the 30 days we keep asking Stripe; expired `usdc_payments` we couldn't check |
| Pending | Not confirmed yet: an open checkout, or a USDC transfer still being checked | `pending`; `usdc_payments` that are `sent` or `verifying` |

- **The last two aren't payments.** Anyone can open a checkout and leave, or submit any transaction. Unresolved ones are
  listed apart, at most five, without the name that was typed. Pending ones are only counted: the Privacy Policy says
  creators see totals of who pressed a support button.
- **Some answers mean there is nothing to list:** Stripe said nobody paid, Base never saw the hash, or the transfer was
  too old to count. PayPal never says a checkout was abandoned, so an unconfirmed one is pending for 48 hours and then
  gone. It still counts if PayPal confirms it later.
- **How much of a reversed payment went back isn't always known.** Before partial refunds were tracked, any refund took
  the whole payment off without recording its amount, and PayPal's message can be unreadable. The page says so, and the
  file leaves `refunded_amount` empty.
- **What we aren't told doesn't show:** refunds and disputes in Stripe, and PayPal reversals that were canceled later.
- `failed` without a `paid_at` is a checkout that couldn't be opened. It isn't a payment.

The same page has all confirmed payments as a CSV (`/api/creators/<username>/payments.csv`). Anyone else asking for that
file gets a 404. `amount` is what the supporter sent, `refunded_amount` what went back, and `status` is `settled`,
`partially_refunded` or `reversed`. Without the reversed rows, `amount` minus `refunded_amount` adds up to the creator's
live total.
