// Human-readable comparisons, also used in discovery files. Keep claims tied to the sources below.
export const COMPARISON_UPDATED = "2026-11-29";

export const ALTERNATIVES = [
  {
    slug: "buy-me-a-coffee",
    name: "Buy Me a Coffee",
    title: "Buy Me a Coffee Alternative for Developers",
    description: "Compare buymeatokens with Buy Me a Coffee: 0% vs 5% platform commission, direct payments, open-source code and support for developers' AI tools.",
    answer: "buymeatokens is an open-source Buy Me a Coffee alternative for developers who want one-off support toward their AI tools. It takes 0% platform commission, and payments go directly to your own Stripe, PayPal or USDC wallet on Base. Buy Me a Coffee charges a 5% platform fee. Payment processing or network fees are separate on both services.",
    context: "A coffee is a familiar way to say thanks. If you maintain a project and pay for AI tools, token bundles give supporters another concrete way to help: contribute toward the tools behind the work. The contribution is money you can spend yourself, rather than credits tied to an AI provider.",
    rows: [
      { label: "Platform commission", ours: "0% on support payments", theirs: "5% per transaction, plus payment processing and applicable payout fees" },
      { label: "Payment destination", ours: "Your own Stripe account, PayPal account or USDC wallet on Base", theirs: "Bank payouts through its payment provider" },
      { label: "Support format", ours: "One-off AI-token bundles or a custom amount", theirs: "One-off support, memberships and a shop" },
      { label: "Project integration", ours: "GitHub sign-in, linked project and live README support badge", theirs: "Creator page and shareable support links" },
      { label: "Source code", ours: "Open source under AGPL-3.0", theirs: "Hosted creator platform" },
    ],
    chooseOurs: "Choose buymeatokens if you build developer tools or open-source projects, want a README badge, and prefer contributions to arrive directly in an account or wallet you control. The 0% platform commission can matter as support grows, but payment processing still has a cost.",
    chooseTheirs: "Choose Buy Me a Coffee if you need a shop or memberships as part of a broader creator business. buymeatokens currently focuses on one-off support. It does not replace a membership community, subscriber content or a digital storefront.",
    migration: "Keep your existing Buy Me a Coffee page while you try a token support page. Sign in with GitHub, connect your own payment method, set your bundle price and add the new link beside your existing README support link. Existing supporters, payments and memberships do not transfer automatically.",
    faqs: [
      { q: "Is buymeatokens a free Buy Me a Coffee alternative?", a: "buymeatokens takes 0% platform commission and subscriptions are not active today. Payment provider and network fees still apply. Current early-access terms and planned subscription pricing are explained below and on the About & transparency page." },
      { q: "Do supporters buy actual AI credits?", a: "No. Token bundles describe the contribution, and the creator receives money to spend on their own tools. buymeatokens does not issue credits for any AI provider or require supporters to have an AI subscription." },
      { q: "Can I use it alongside Buy Me a Coffee or GitHub Sponsors?", a: "Yes. You can keep more than one funding link in your README or GitHub FUNDING.yml. Existing memberships and payment history stay with their original platform; buymeatokens does not import them." },
    ],
    sources: [
      { label: "Buy Me a Coffee: platform, processing and payout fees", url: "https://help.buymeacoffee.com/en/articles/8105744" },
      { label: "Buy Me a Coffee: product features", url: "https://www.buymeacoffee.com/" },
    ],
  },
  {
    slug: "ko-fi",
    name: "Ko-fi",
    title: "Ko-fi Alternative for Developers and Open Source",
    description: "Looking for a Ko-fi alternative? Compare buymeatokens on direct payments, AI-token support, README badges, USDC on Base and 0% platform commission.",
    answer: "buymeatokens is an open-source Ko-fi alternative for developers collecting one-off support toward AI tools. Both services can send payments directly to a creator's account. buymeatokens adds AI-token bundles, a live README badge and USDC on Base, with 0% platform commission. Ko-fi offers memberships, a shop and commissions; its service fees depend on the features and settings used.",
    context: "Ko-fi serves many kinds of creators, from artists to writers. A developer may instead want a support page centered on a GitHub project and the AI tools used to maintain it. buymeatokens makes that request specific without asking you to run a membership program or promise subscriber content.",
    rows: [
      { label: "Platform commission", ours: "0% on support payments", theirs: "0–5% service fees depending on payment type, plan and Contributor settings" },
      { label: "Payment destination", ours: "Your own Stripe account, PayPal account or USDC wallet on Base", theirs: "Your own PayPal or Stripe account" },
      { label: "Support format", ours: "One-off AI-token bundles or a custom amount", theirs: "Tips, memberships, shop sales and commissions" },
      { label: "Project integration", ours: "GitHub sign-in, linked project and live README support badge", theirs: "Creator page, support links and widgets" },
      { label: "USDC on Base", ours: "Direct wallet payments; experimental", theirs: "PayPal and Stripe are the documented payment options" },
    ],
    chooseOurs: "Choose buymeatokens if your audience uses your software and you want a contribution framed around its AI costs. A live README badge keeps that request close to your code. You can connect PayPal, a restricted Stripe key or an experimental USDC payment option on Base, subject to provider and regional availability.",
    chooseTheirs: "Choose Ko-fi if you sell downloads, take commissions or offer recurring member benefits. Ko-fi can already provide 0% service fees on one-off tips with the appropriate settings, so a fee saving is not guaranteed. buymeatokens does not currently offer a shop, commissions or recurring memberships.",
    migration: "You can add a token support link beside your Ko-fi link and let supporters choose. Create a buymeatokens page, connect a payment method, and copy its badge into your README. Ko-fi memberships, orders and past payments stay on Ko-fi; there is no automatic account or subscription migration.",
    faqs: [
      { q: "Is buymeatokens cheaper than Ko-fi?", a: "Not in every case. Ko-fi can charge 0% service fees on one-off tips, depending on settings, while buymeatokens takes 0% platform commission on support payments. Compare the payment type, Contributor settings, plan and processing fees you would actually use." },
      { q: "Do Ko-fi and buymeatokens both pay creators directly?", a: "Yes. Ko-fi documents direct payments to PayPal or Stripe. buymeatokens also sends payments directly to a creator's connected Stripe or PayPal account and supports experimental wallet-to-wallet USDC payments on Base. Provider settlement times and restrictions still apply." },
      { q: "Can I replace my Ko-fi memberships or shop with buymeatokens?", a: "buymeatokens currently supports one-off contributions rather than memberships, shop orders or commissions. Keep Ko-fi for those features if you use them. A token page can be an additional way for users to support your development work." },
    ],
    sources: [
      { label: "Ko-fi: pricing, payment methods and features", url: "https://ko-fi.com/pricing" },
      { label: "Ko-fi: service fees and Contributor settings", url: "https://help.ko-fi.com/hc/en-us/articles/360002506494-Does-Ko-fi-take-a-fee" },
    ],
  },
] as const;

export function getAlternative(slug: string) {
  return ALTERNATIVES.find((alternative) => alternative.slug === slug);
}
