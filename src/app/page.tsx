import type { Metadata } from "next";
import Link from "next/link";
import { CommunityCard } from "@/components/community-card";
import { DemoSupportCard } from "@/components/demo-support-card";
import { Preloader } from "@/components/preloader";
import { Reveal, RevealLines } from "@/components/reveal";
import { SolidGlyph } from "@/components/glyph";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { HomeHero } from "@/components/home-hero";
import { listRecentCreators } from "@/lib/applications";
import { accessCopy } from "@/lib/access-copy";
import { categoryOf, getBundledPublishedPosts } from "@/lib/blog";
import { getPublishedPosts } from "@/lib/blog-store";
import { DISCORD_URL, IDEAS_URL } from "@/lib/config";
import { faqJsonLd, homepageJsonLd, jsonLdScript, organizationJsonLd, softwareJsonLd, websiteJsonLd } from "@/lib/seo";

const homeFaqs = (copy: ReturnType<typeof accessCopy>) => [
  {
    q: "What is Buy Me a Tokens?",
    a: "Buy Me a Tokens (buymeatokens) is an open-source support platform for developers and makers. Supporters contribute toward your AI tools through AI-token bundles, with 0% platform commission. Payments go directly to your own Stripe, PayPal or USDC wallet; provider and network fees may apply.",
  },
  {
    q: "Can I start right away?",
    a: `Continue with GitHub, pick a page name and add PayPal, USDC or Stripe. ${copy.offer} Signing in or receiving application approval alone does not earn lifetime free access.`,
  },
  {
    q: "What exactly do supporters send?",
    a: "A thank-you measured in AI tokens. Supporters choose a bundle or a custom amount and contribute through the creator's available payment methods. The creator receives money to spend on their tools; buymeatokens does not issue AI provider credits.",
  },
  {
    q: "Where do the payments go?",
    a: "Straight to the creator: PayPal to their PayPal account, card payments to their Stripe account, and USDC on Base to their wallet. buymeatokens does not hold funds. Stripe uses a restricted key with Checkout Sessions: Write and every other permission set to None, for creating and checking checkout sessions. You can revoke it at any time.",
  },
  {
    q: "How much does buymeatokens take?",
    a: `0% platform commission on every payment. ${copy.pricing} Earned lifetime free access remains exempt. Payment provider and network fees may still apply.`,
  },
  {
    q: "Who can support me?",
    a: "Supporters can use the payment methods you enable: PayPal, cards through Stripe, or USDC on Base. Availability, country restrictions and settlement schedules depend on the provider, wallet and network. USDC offers an alternative where Stripe or PayPal is unavailable; availability is not guaranteed everywhere.",
  },
  {
    q: "Is there a payout schedule or minimum withdrawal?",
    a: "No platform-managed payout schedule or minimum withdrawal applies because buymeatokens does not hold your funds. Payments go directly to your connected account or wallet. Bank settlement timing and processing fees depend on your payment provider.",
  },
  {
    q: "What does lifetime free access cover?",
    a: "Pages created during the testing period receive an account benefit covering all current and future creator features, with no platform subscription for as long as buymeatokens operates. Existing creator pages receive the same benefit. Provider and network fees are separate. If the platform closes, money you have already received remains in your own account or wallet.",
  },
  {
    q: "Who is behind buymeatokens? Is it open source?",
    a: "Renan is building buymeatokens independently to learn what developers need. Yes, it's open source: the full code is on GitHub under the AGPL-3.0, and anyone can read it, run it, suggest ideas and contribute. The About & transparency page documents the current service and the free access commitment.",
  },
  {
    q: "Can I put it in my README?",
    a: "Yes. Every page comes with a badge that shows a live count of the AI tokens your supporters have sent you. Paste one line of Markdown and you're done.",
  },
];

// Real creators shown under the call to action; refreshed every few minutes.
export const revalidate = 300;

export const metadata: Metadata = { alternates: { canonical: "/" } };

// Guides linked from the homepage: the pillar posts for each audience.
const GUIDE_SLUGS = ["reduce-claude-code-token-usage", "reduce-llm-api-costs", "what-1-million-tokens-buys"];

export default async function Home() {
  const copy = accessCopy();
  const faqs = homeFaqs(copy);
  const [creators, posts] = await Promise.all([
    listRecentCreators().catch(() => []),
    process.env.NEXT_PHASE === "phase-production-build" ? getBundledPublishedPosts() : getPublishedPosts().catch(() => []),
  ]);
  const guides = GUIDE_SLUGS.flatMap((slug) => posts.filter((post) => post.slug === slug));
  const jsonLd = [organizationJsonLd(), websiteJsonLd(), homepageJsonLd(), softwareJsonLd(), faqJsonLd(faqs)];
  return (
    <>
      <Preloader />
      <SiteHeader surface="white" />
      {/* The home page is white from the hero to the footer. */}
      <main className="bg-white">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
        <HomeHero creators={creators} />

        <section className="wrap flex min-h-svh flex-col justify-center py-12 md:py-16">
          <div className="mb-8 md:mb-12">
            <RevealLines className="display text-[clamp(2.5rem,5vw,4.5rem)]" lines={["See it in action."]} />
          </div>
          <div className="relative overflow-hidden rounded-[18px] bg-night px-[clamp(1rem,calc(1rem+(100vw-360px)/3),1.5rem)] py-12 text-white sm:px-12 md:px-20 md:py-16">
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-72 -left-52 size-[560px] rounded-full border border-white/[0.06]"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-96 -left-24 size-[560px] rounded-full border border-white/[0.04]"
            />
            <div className="relative grid grid-cols-1 gap-14 lg:grid-cols-2 lg:items-stretch lg:gap-16">
              <div className="flex flex-col justify-between gap-12">
                <div>
                  <p className="eyebrow flex items-center gap-2 text-white/60">
                    <span className="size-1.5 rounded-full bg-fuel" />
                    The support experience
                  </p>
                  <RevealLines
                    className="display mt-8 text-[clamp(2.75rem,6vw,5.75rem)]"
                    lines={[
                      "Good work",
                      "deserves",
                      <span key="fuel" className="text-fuel">
                        fuel.
                      </span>,
                    ]}
                  />
                </div>
                <Reveal delay={300}>
                  <p className="max-w-md text-[15px] leading-relaxed text-white/60">
                    Meet the simplest way to thank the developers who make your tools possible.{" "}
                    <span className="font-semibold text-white">Every payment goes straight to them.</span>
                  </p>
                </Reveal>
              </div>
              <div className="relative flex items-center md:justify-center">
                <DemoSupportCard />
              </div>
            </div>
          </div>
        </section>

        {/* Questions: the title with where to ask beside it, then the questions in two columns. One answer is open at a
            time (details sharing a name close each other). */}
        <section id="faq" className="wrap flex min-h-svh scroll-mt-0 flex-col justify-center py-16 md:py-24">
          <div>
            <RevealLines className="display text-[clamp(2.25rem,9vw,2.75rem)] md:text-[clamp(2.5rem,5vw,4.5rem)]" lines={["Questions & answers"]} />
            <Reveal delay={150}>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted md:text-base">
                Everything you need to know before putting your link out into the world.
              </p>
            </Reveal>
          </div>
          <Reveal delay={150} className="mt-8 grid grid-cols-1 gap-x-12 md:mt-14 md:grid-cols-2 md:items-start">
            {[faqs.slice(0, Math.ceil(faqs.length / 2)), faqs.slice(Math.ceil(faqs.length / 2))].map((column, c) => (
              <div key={c} className={c === 0 ? "border-line md:border-b" : "border-b border-line"}>
                {column.map((faq) => (
                  <details key={faq.q} name="home-faq" className="faq-item group border-t border-line">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-3.5 text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink transition-colors hover:text-iris focus-visible:text-iris focus-visible:outline-none md:py-[18px] md:text-[16px] [&::-webkit-details-marker]:hidden">
                      {faq.q}
                      <SolidGlyph name="plus" className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-45 group-open:text-ink" />
                    </summary>
                    <p className="pb-5 text-[15px] leading-relaxed text-muted">{faq.a}</p>
                  </details>
                ))}
                {c === 1 && (
                  <details name="home-faq" className="faq-item group border-t border-line">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-3.5 text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink transition-colors hover:text-iris focus-visible:text-iris focus-visible:outline-none md:py-[18px] md:text-[16px] [&::-webkit-details-marker]:hidden">
                      I have more questions. Where can I ask?
                      <SolidGlyph name="plus" className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-45 group-open:text-ink" />
                    </summary>
                    <p className="pb-5 text-[15px] leading-relaxed text-muted">
                      Read{" "}
                      <Link href="/about" className="font-medium text-ink underline underline-offset-4">
                        About &amp; transparency
                      </Link>{" "}
                      for how buymeatokens works and where payments go, or{" "}
                      <a href={DISCORD_URL} target="_blank" rel="noreferrer" className="font-medium text-ink underline underline-offset-4">
                        ask the community on Discord
                      </a>
                      .
                    </p>
                  </details>
                )}
              </div>
            ))}
          </Reveal>
        </section>

        {/* The blog and the community card, on the same white as the questions above; the posts are paper cards so
            they still stand out, and the community card sits right under them. */}
        <div className="min-h-[calc(100svh+4rem)] pb-16 pt-16 md:min-h-[calc(100svh+6rem)] md:pt-24">
        {guides.length > 0 && (
          <section id="guides" className="wrap scroll-mt-6">
            <RevealLines className="display text-[clamp(2.5rem,5vw,4.5rem)]" lines={["Fewer tokens.", "Same work."]} />
            {/* Three columns from md; on phones the posts are a swipe row, so the section still fits one screen. */}
            <ul className="-mx-6 mt-8 flex snap-x snap-mandatory scroll-px-6 gap-3 overflow-x-auto px-6 pb-1 [scrollbar-width:none] sm:-mx-10 sm:scroll-px-10 sm:px-10 md:mx-0 md:mt-10 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
              {guides.map((post, index) => (
                <li key={post.slug} className="w-[84%] min-w-0 shrink-0 snap-start sm:w-[60%] md:w-auto">
                  <Reveal delay={index * 120} className="h-full">
                    <Link href={`/blog/${post.slug}`} className="card group flex h-full flex-col bg-paper p-6 transition hover:border-ink/25 sm:p-7">
                      <p className="eyebrow">{categoryOf(post).name}</p>
                      <h3 className="mt-4 font-display text-2xl font-semibold leading-snug tracking-[-0.03em] group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">
                        {post.title}
                      </h3>
                      <p className="mt-4 flex-1 text-sm leading-relaxed text-muted">{post.description}</p>
                      <p className="mt-5 text-xs font-medium text-muted">{post.readingMinutes} min read</p>
                    </Link>
                  </Reveal>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-end">
              <Link href="/blog" className="link-arrow">
                All guides <SolidGlyph name="arrow-up-right" className="size-3" />
              </Link>
            </div>
          </section>
        )}

        <section id="community" className="wrap mt-8 scroll-mt-6">
          <Reveal>
            <CommunityCard
              eyebrow="Community"
              title="Meet the builders on Discord."
              text="Give feedback, show what you're building, and meet other open source developers and the people who support them."
              links={[
                { href: DISCORD_URL, label: "Join the Discord" },
                { href: IDEAS_URL, label: "Vote on ideas" },
              ]}
            />
          </Reveal>
        </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
