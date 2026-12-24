import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { AppHeader } from "@/components/app-header";
import { SolidGlyph, type SolidGlyphName } from "@/components/glyph";
import { GitHubIcon, TokenTile } from "@/components/icons";
import { LegalFooter } from "@/components/legal-footer";
import { SocialIcon } from "@/components/social-icons";
import { DISCORD_URL, SOURCE_URL } from "@/lib/config";
import { DISCORD_ROLE_CHANNEL_URL, type RoleResult } from "@/lib/discord-roles";
import { first } from "@/lib/format";

type Action = { label: string; href: string; mark?: "discord" | "github" };
type Outcome = {
  /** "granted" is the iris check with tokens hopping out of it, as at the end of setup. */
  icon: SolidGlyphName | "discord" | "granted";
  tone?: "error";
  title: string;
  body: string;
  primary: Action;
  secondary?: Action;
};

const BACK: Action = { label: "Back to Discord", href: DISCORD_ROLE_CHANNEL_URL, mark: "discord" };
const CREATE_PAGE: Action = { label: "Create your page", href: "/api/auth/github", mark: "github" };
const FIRST_ISSUE: Action = { label: "Find a first issue", href: `${SOURCE_URL}/contribute` };

/** Every way a verification from the Discord role message can end, plus the page on its own. */
const OUTCOMES: Record<RoleResult | "start", Outcome> = {
  start: {
    icon: "discord",
    title: "Get your Discord roles",
    body: "Open the role message in Discord and choose Get your roles. One GitHub sign-in checks both roles.",
    primary: { label: "Open the role message", href: DISCORD_ROLE_CHANNEL_URL, mark: "discord" },
    secondary: { label: "Join the server", href: DISCORD_URL },
  },
  both: {
    icon: "granted",
    title: "Both roles granted",
    body: "You have a buymeatokens page and a merged pull request. The Creator and Contributor roles have been added to your Discord account.",
    primary: BACK,
  },
  creator: {
    icon: "granted",
    title: "Creator role granted",
    body: "Your buymeatokens page is verified. Once a pull request of yours is merged, choose Get your roles again for the Contributor role.",
    primary: BACK,
    secondary: FIRST_ISSUE,
  },
  contributor: {
    icon: "granted",
    title: "Contributor role granted",
    body: "We found your merged pull request. Create your page with this GitHub account, then choose Get your roles again for the Creator role.",
    primary: BACK,
    secondary: CREATE_PAGE,
  },
  none: {
    icon: "user",
    title: "No roles yet",
    body: "Creator needs a buymeatokens page and Contributor needs a merged pull request, both on this GitHub account.",
    primary: CREATE_PAGE,
    secondary: FIRST_ISSUE,
  },
  canceled: {
    icon: "x",
    title: "Verification canceled",
    body: "Nothing changed. Open the role message in Discord to start again.",
    primary: BACK,
  },
  expired: {
    icon: "lock",
    title: "This link has expired",
    body: "Verification links work for 10 minutes. Choose your role in Discord again to get a new one.",
    primary: BACK,
  },
  unavailable: {
    icon: "info",
    title: "Verification is temporarily unavailable",
    body: "Try again in a moment. If it keeps happening, let a server admin know.",
    primary: BACK,
  },
  failed: {
    icon: "alert",
    tone: "error",
    title: "We couldn’t verify your role",
    body: "Start again from Discord. If it keeps happening, let a server admin know.",
    primary: BACK,
  },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function outcomeOf(result: string | undefined): Outcome {
  return result && result !== "start" && Object.hasOwn(OUTCOMES, result) ? OUTCOMES[result as RoleResult] : OUTCOMES.start;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { title: outcomeOf(first((await searchParams).result)).title, robots: { index: false, follow: false } };
}

// Token tiles that hop out of the check mark, like the end of setup.
const BURST = [
  { jx: "-92px", jy: "-70px", rot: "-16deg", delay: 250 },
  { jx: "-46px", jy: "-104px", rot: "10deg", delay: 330 },
  { jx: "6px", jy: "-118px", rot: "-6deg", delay: 290 },
  { jx: "54px", jy: "-100px", rot: "14deg", delay: 370 },
  { jx: "96px", jy: "-64px", rot: "-12deg", delay: 310 },
];

function OutcomeIcon({ icon, tone }: Pick<Outcome, "icon" | "tone">) {
  if (icon === "granted") {
    return (
      <div className="relative">
        {BURST.map((b, i) => (
          <span
            key={i}
            aria-hidden
            className="setup-burst pointer-events-none absolute left-1/2 top-1/2 -ml-3.5 -mt-3"
            style={{ "--jx": b.jx, "--jy": b.jy, "--rot": b.rot, animationDelay: `${b.delay}ms` } as CSSProperties}
          >
            <TokenTile className="h-6 w-7 shadow-[0_8px_20px_-8px_rgba(91,108,242,0.7)]" />
          </span>
        ))}
        <span className="setup-pop relative grid size-16 place-items-center rounded-full bg-iris text-white shadow-[0_18px_40px_-16px_rgba(91,108,242,0.9)]">
          <SolidGlyph name="check" className="size-7" />
        </span>
      </div>
    );
  }
  const colors = tone === "error" ? "bg-red-50 text-red-600" : "bg-lilac-soft text-iris";
  return (
    <span className={`setup-pop grid size-14 place-items-center rounded-2xl ${colors}`}>
      {icon === "discord" ? <SocialIcon network="discord" className="size-7" /> : <SolidGlyph name={icon} className="size-6" />}
    </span>
  );
}

function ActionLink({ action, primary }: { action: Action; primary?: boolean }) {
  // Discord and GitHub are other sites; the GitHub sign-in is ours and stays in this tab.
  const external = action.href.startsWith("https://");
  return (
    <a
      href={action.href}
      {...(external ? { rel: "noopener" } : {})}
      className={`${primary ? "btn-dark" : "btn-line"} h-12 w-full gap-2.5 py-0 sm:w-auto`}
    >
      {action.mark === "discord" && <SocialIcon network="discord" className="size-[18px] shrink-0" />}
      {action.mark === "github" && <GitHubIcon className="size-[18px] shrink-0" />}
      {action.label}
    </a>
  );
}

/** Where verification from the Discord role message lands: one centered card with the outcome and the way back. */
export default async function DiscordRolesPage({ searchParams }: Props) {
  const outcome = outcomeOf(first((await searchParams).result));
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader />
      <main className="flex flex-1 items-start justify-center px-4 pb-10 pt-6 sm:items-center sm:px-6 sm:pb-16 sm:pt-10">
        <section
          aria-labelledby="outcome-title"
          className="w-full max-w-[520px] rounded-[20px] border border-line bg-white shadow-[0_30px_70px_-40px_rgba(28,28,30,0.35)]"
        >
          <div className="stagger flex flex-col items-center px-5 pb-6 pt-9 text-center sm:px-10 sm:pb-9 sm:pt-12">
            <OutcomeIcon icon={outcome.icon} tone={outcome.tone} />
            <h1
              id="outcome-title"
              className="mt-6 font-display text-[26px] font-semibold leading-[1.15] tracking-[-0.035em] text-balance sm:text-[28px]"
            >
              {outcome.title}
            </h1>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted text-pretty sm:text-[15px]">{outcome.body}</p>
            <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:justify-center">
              <ActionLink action={outcome.primary} primary />
              {outcome.secondary && <ActionLink action={outcome.secondary} />}
            </div>
          </div>
        </section>
      </main>
      <LegalFooter />
    </div>
  );
}
