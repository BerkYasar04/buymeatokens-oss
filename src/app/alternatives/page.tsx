import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ALTERNATIVES } from "@/lib/alternatives";
import { PRODUCT_IMAGE } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Buy Me a Coffee & Ko-fi Alternatives for Developers",
  description: "Compare buymeatokens with Buy Me a Coffee and Ko-fi. See fees, direct payments, GitHub README badges and which developer support platform fits your project.",
  alternates: { canonical: "/alternatives" },
};

export default function AlternativesPage() {
  return (
    <>
      <SiteHeader />
      <main className="wrap py-16 md:py-24">
        <div className="max-w-3xl">
          <h1 className="display text-[clamp(2.5rem,6vw,4.5rem)]">Support for the tools behind your code.</h1>
          <p className="mt-6 text-lg leading-relaxed text-muted">
            Buy Me a Tokens (buymeatokens) is an open-source Buy Me a Coffee and Ko-fi alternative for
            developers. Collect one-off support toward your AI tools, with 0% platform commission and
            payments directly to your own Stripe, PayPal or USDC wallet. Provider and network fees apply.
          </p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {ALTERNATIVES.map((alternative) => (
            <article key={alternative.slug} className="card p-6 sm:p-8">
              <h2 className="text-2xl font-semibold"><Link href={`/alternatives/${alternative.slug}`} className="hover:text-iris">{alternative.title}</Link></h2>
              <p className="mt-4 leading-relaxed text-muted">{alternative.description}</p>
              <Link href={`/alternatives/${alternative.slug}`} className="mt-6 inline-block font-semibold text-iris-ink underline underline-offset-4">Compare with {alternative.name}</Link>
            </article>
          ))}
        </div>
        <figure className="mt-12">
          <img src={PRODUCT_IMAGE} width={1440} height={1000} alt="An example buymeatokens creator page with an AI-token funding goal and direct support form" className="h-auto w-full rounded-2xl border border-line" loading="lazy" />
          <figcaption className="mt-3 text-sm text-muted">A creator page with illustrative data. Creators set their own bundle prices and payment methods.</figcaption>
        </figure>
        <p className="mt-10 max-w-3xl leading-relaxed text-muted">
          Looking for recurring sponsors or a shared project budget? Our <Link href="/blog/buy-me-a-coffee-alternatives-developers" className="text-iris-ink underline underline-offset-4">developer funding comparison</Link> also
          covers GitHub Sponsors, Patreon and Open Collective. Read <Link href="/about" className="text-iris-ink underline underline-offset-4">About &amp; transparency</Link> for current pricing and early-access terms.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
