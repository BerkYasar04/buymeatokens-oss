import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { StartButton } from "@/components/start-cta";
import { accessCopy } from "@/lib/access-copy";
import { ALTERNATIVES, COMPARISON_UPDATED, getAlternative } from "@/lib/alternatives";
import { appUrl, SOURCE_URL } from "@/lib/config";
import { faqJsonLd, jsonLdScript, PRODUCT_IMAGE } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;

export function generateStaticParams() {
  return ALTERNATIVES.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const alternative = getAlternative((await params).slug);
  if (!alternative) notFound();
  const url = `/alternatives/${alternative.slug}`;
  return {
    title: alternative.title,
    description: alternative.description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: "buymeatokens", title: alternative.title, description: alternative.description, url,
      images: [{ url: PRODUCT_IMAGE, width: 1440, height: 1000, alt: "A buymeatokens creator support page" }] },
    twitter: { card: "summary_large_image", title: alternative.title, description: alternative.description,
      images: [PRODUCT_IMAGE] },
  };
}

export default async function AlternativePage({ params }: Props) {
  const alternative = getAlternative((await params).slug);
  if (!alternative) notFound();
  const copy = accessCopy();
  const base = appUrl();
  const url = `${base}/alternatives/${alternative.slug}`;
  const faqs = [...alternative.faqs];
  const jsonLd = [
    {
      "@context": "https://schema.org", "@type": "WebPage", "@id": url,
      url, name: alternative.title, description: alternative.description, dateModified: COMPARISON_UPDATED,
      inLanguage: "en", isPartOf: { "@id": `${base}/#website` },
      about: { "@id": `${base}/#application` },
      primaryImageOfPage: { "@type": "ImageObject", url: `${base}${PRODUCT_IMAGE}`, width: 1440, height: 1000 },
      publisher: { "@type": "Organization", name: "buymeatokens", url: base },
    },
    {
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: base },
        { "@type": "ListItem", position: 2, name: "Alternatives", item: `${base}/alternatives` },
        { "@type": "ListItem", position: 3, name: alternative.title, item: url },
      ],
    },
    faqJsonLd(faqs),
  ];
  return (
    <>
      <SiteHeader />
      <main className="wrap py-12 md:py-20">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
        <nav aria-label="Breadcrumb" className="text-sm text-muted"><Link href="/alternatives" className="underline underline-offset-4">Alternatives</Link> / {alternative.name}</nav>
        <article className="mt-8 max-w-4xl">
          <h1 className="display text-[clamp(2.4rem,6vw,4.5rem)]">{alternative.title}</h1>
          <p className="mt-6 text-lg leading-relaxed">{alternative.answer}</p>
          <p className="mt-5 leading-relaxed text-muted">{alternative.context}</p>
          <p className="mt-5 text-sm text-muted">Published by buymeatokens · Updated <time dateTime={COMPARISON_UPDATED}>November 29, 2026</time>. This is our own comparison; we are not affiliated with {alternative.name}.</p>

          <section className="mt-12">
            <h2 className="text-2xl font-semibold">buymeatokens vs {alternative.name}</h2>
            <div className="mt-6 overflow-x-auto rounded-2xl border border-line">
              <table className="w-full min-w-[560px] text-left text-sm leading-relaxed">
                <caption className="sr-only">Features and fees of buymeatokens and {alternative.name}</caption>
                <thead className="bg-paper"><tr><th scope="col" className="p-4">Feature</th><th scope="col" className="p-4">buymeatokens</th><th scope="col" className="p-4">{alternative.name}</th></tr></thead>
                <tbody>{alternative.rows.map((row) => <tr key={row.label} className="border-t border-line"><th scope="row" className="p-4 font-medium">{row.label}</th><td className="p-4">{row.ours}</td><td className="p-4">{row.theirs}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-muted md:hidden">Scroll the table to compare both platforms.</p>
            <p className="mt-4 text-sm leading-relaxed text-muted">Payment processing, currency conversion and network fees may apply separately. Fees, country availability and features can change; check the official sources below.</p>
          </section>

          <section className="mt-12 space-y-4 leading-relaxed text-muted">
            <h2 className="text-2xl font-semibold text-ink">Which fits your project?</h2>
            <p>{alternative.chooseOurs}</p><p>{alternative.chooseTheirs}</p>
            <p>buymeatokens is independently built and in early access. Its <a href={SOURCE_URL} className="text-iris-ink underline underline-offset-4">AGPL-3.0 source code</a> is public. USDC payments are experimental, and payment methods depend on the creator&apos;s provider, country and account.</p>
          </section>

          <section className="mt-12 space-y-4 leading-relaxed text-muted">
            <h2 className="text-2xl font-semibold text-ink">What does buymeatokens cost?</h2>
            <p>0% platform commission on support payments. {copy.offer}</p>
            <p>{copy.pricing} Earned lifetime free access is exempt. Provider and network fees are separate. See <Link href="/about#pricing" className="text-iris-ink underline underline-offset-4">current pricing and commitments</Link>.</p>
          </section>

          <section className="mt-12 space-y-4 leading-relaxed text-muted">
            <h2 className="text-2xl font-semibold text-ink">Try it alongside {alternative.name}</h2>
            <p>{alternative.migration}</p>
            <p>Follow our guide to <Link href="/blog/add-support-button-github-readme" className="text-iris-ink underline underline-offset-4">adding a support button to your GitHub README</Link> for the badge and FUNDING.yml setup.</p>
            <div className="pt-2"><StartButton /></div>
          </section>

          <section className="mt-12">
            <h2 className="text-2xl font-semibold">Frequently asked questions</h2>
            <div className="mt-6 divide-y divide-line border-y border-line">{faqs.map((faq) => <details key={faq.q} className="py-5"><summary className="cursor-pointer text-base font-semibold">{faq.q}</summary><p className="mt-3 leading-relaxed text-muted">{faq.a}</p></details>)}</div>
          </section>

          <section className="mt-12">
            <h2 className="text-2xl font-semibold">Sources and other options</h2>
            <ul className="mt-5 list-disc space-y-3 pl-5 leading-relaxed">{alternative.sources.map((source) => <li key={source.url}><a href={source.url} className="text-iris-ink underline underline-offset-4">{source.label}</a></li>)}<li><Link href="/about" className="text-iris-ink underline underline-offset-4">buymeatokens: current service, pricing and early-access terms</Link></li></ul>
            <p className="mt-5 leading-relaxed text-muted">For GitHub Sponsors, Patreon and Open Collective, see our <Link href="/blog/buy-me-a-coffee-alternatives-developers" className="text-iris-ink underline underline-offset-4">developer funding comparison</Link>.</p>
            <nav aria-label="Other comparisons" className="mt-5 flex flex-wrap gap-5">{ALTERNATIVES.filter((other) => other.slug !== alternative.slug).map((other) => <Link key={other.slug} href={`/alternatives/${other.slug}`} className="text-iris-ink underline underline-offset-4">{other.title}</Link>)}</nav>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
