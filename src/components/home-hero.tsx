import { Fragment, type CSSProperties, type ReactNode } from "react";
import { SolidGlyph } from "./glyph";
import { HeroDepth } from "./hero-depth";
import { TokenCoin } from "./icons";
import { Reveal, RevealLines } from "./reveal";
import { HeroCta, type CreatorChip } from "./start-cta";

/**
 * A small piece of the real product floating in a corner of the hero, tilted a little. The values are illustrative and
 * belong to no one: no names, no quotes, no other companies' products.
 */
function Piece({
  className,
  depth,
  rotate,
  delay,
  children,
}: {
  className: string;
  depth: number;
  rotate: number;
  delay: number;
  children: ReactNode;
}) {
  const style = { "--depth": depth, "--r": `${rotate}deg`, "--sd": `${delay}ms` } as CSSProperties;
  return (
    <div aria-hidden className={`hero-piece ${className}`} style={style}>
      <div className="hero-piece-card rounded-2xl bg-white p-3.5 text-left shadow-[0_22px_44px_-22px_rgba(28,28,30,0.3)] ring-1 ring-black/[0.06]">
        {children}
      </div>
    </div>
  );
}

const LABEL = "text-[14px] font-medium leading-none text-muted";
const VALUE = "font-display text-[17px] font-semibold leading-none tracking-[-0.03em] text-ink";

/**
 * The homepage hero, on white: one big line in the middle, the button and the creators who already have a page, and
 * four pieces of the product in the corners (new support, the amount picker, a page link, a monthly goal).
 * buymeatokens is a support platform, so the words say support and cover, never buy.
 */
export function HomeHero({ creators }: { creators: CreatorChip[] }) {
  return (
    <section className="relative isolate overflow-hidden bg-white">
      <HeroDepth className="wrap relative flex min-h-[calc(100svh-69px)] flex-col items-center justify-center py-12 text-center md:min-h-[calc(100svh-85px)]">
        <div className="mx-auto w-full max-w-[1240px]">
          {/* Above the line: new support on the left, the page link on the right. */}
          <div className="mb-7 flex items-end justify-center lg:mb-6 lg:justify-between lg:px-[2%] [@media(max-height:720px)]:lg:mb-3">
            <Piece className="" depth={1} rotate={-5} delay={160}>
              <div className="flex items-center gap-3 pr-2">
                <TokenCoin className="size-10" />
                <div className="space-y-1.5">
                  <p className={LABEL}>New support · just now</p>
                  <p className={VALUE}>+3M AI tokens</p>
                </div>
              </div>
            </Piece>
            <Piece className="mb-5 max-lg:hidden" depth={0.8} rotate={4} delay={200}>
              <div className="flex items-center gap-2.5 pr-1 text-[14px]">
                <span className="grid size-8 place-items-center rounded-lg bg-paper text-ink">
                  <SolidGlyph name="link" className="size-3.5" />
                </span>
                <span>
                  <span className="text-muted">buymeatokens.com/</span>
                  <span className="font-semibold text-ink">you</span>
                </span>
                <SolidGlyph name="copy" className="ml-1 size-3.5 text-muted" />
              </div>
            </Piece>
          </div>

          <RevealLines
            as="h1"
            afterLoad
            delay={120}
            stagger={140}
            className="display text-[clamp(2.6rem,13.5vw,4.5rem)] sm:text-[clamp(2rem,min(7.4vw,12svh),6.75rem)]"
            lines={[
              // Four lines on a phone, so the headline stays big; two from sm up, kept short enough for a laptop screen.
              <Fragment key="ship">
                You ship
                <br className="sm:hidden" /> the code.
              </Fragment>,
              <Fragment key="tokens">
                They cover the
                <br className="sm:hidden" />{" "}
                <TokenCoin className="size-[0.86em] -translate-y-[0.07em] align-middle" />{" "}
                <span className="text-iris">AI tokens.</span>
              </Fragment>,
            ]}
          />
          <Reveal afterLoad delay={380} className="mx-auto mt-7 max-w-[35rem] text-base leading-relaxed text-muted md:mt-8 md:text-xl [@media(max-height:720px)]:md:mt-5">
            A support page and README badge for developers who build with AI. Every payment goes straight to you.
          </Reveal>

          {/* Under it: the amount picker, the call to action, the monthly goal. */}
          <div className="mt-10 grid items-center gap-8 md:mt-12 lg:grid-cols-[1fr_auto_1fr] [@media(max-height:720px)]:md:mt-6">
            <Piece className="justify-self-start max-lg:hidden lg:ml-[4%]" depth={0.6} rotate={4} delay={240}>
              <p className={LABEL}>Choose an amount</p>
              <div className="mt-2.5 flex gap-1.5">
                {["1M", "3M", "5M"].map((v) => (
                  <span
                    key={v}
                    className={`grid h-10 w-14 place-items-center rounded-xl border text-[14px] font-semibold tracking-[-0.02em] ${
                      v === "3M" ? "border-iris bg-lilac-soft text-iris" : "border-line text-ink"
                    }`}
                  >
                    {v}
                  </span>
                ))}
              </div>
              <p className={`mt-2.5 ${LABEL}`}>AI tokens</p>
            </Piece>
            <Reveal afterLoad delay={480} className="w-full">
              <HeroCta creators={creators} />
            </Reveal>
            <Piece className="justify-self-end max-lg:hidden lg:mr-[4%]" depth={1.2} rotate={-4} delay={280}>
              <div className="flex items-center gap-3 pr-2">
                <svg viewBox="0 0 36 36" className="size-11 -rotate-90">
                  <circle cx="18" cy="18" r="15" fill="none" stroke="#eef0fe" strokeWidth="4" />
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke="#5b6cf2"
                    strokeWidth="4"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray="60 100"
                  />
                </svg>
                <div className="space-y-1.5">
                  <p className={LABEL}>Monthly goal</p>
                  <p className={VALUE}>
                    30M <span className="text-muted">/ 50M</span>
                  </p>
                </div>
              </div>
            </Piece>
          </div>
        </div>
      </HeroDepth>
    </section>
  );
}
