import Link from "next/link";
import { Avatar } from "./avatar";
import { GitHubIcon } from "./icons";
import { SolidGlyph } from "./glyph";
import { SignedInSwitch } from "./signed-in-switch";

const BUTTON =
  "btn-dark w-full justify-between gap-3 px-5 py-5 text-[15px] shadow-[0_24px_60px_-30px_rgba(28,28,30,0.8)] max-[360px]:justify-center sm:w-auto sm:gap-8 sm:pl-7 sm:pr-6";

export type CreatorChip = { username: string; displayName: string; avatarUrl: string | null };

/** Straight into GitHub sign-in, then onboarding. A visitor who is signed in already gets their dashboard. */
export function StartButton() {
  return (
    <SignedInSwitch
      signedOut={
        <a href="/api/auth/github" className={BUTTON}>
          <span className="inline-flex items-center gap-3">
            <GitHubIcon className="size-5 shrink-0" />
            <span className="sm:hidden">Continue with GitHub</span>
            <span className="hidden sm:inline">Create your page with GitHub</span>
          </span>
          <SolidGlyph name="arrow-up-right" className="size-3.5 shrink-0 max-[360px]:hidden" />
        </a>
      }
      signedIn={
        <a href="/dashboard" className={BUTTON}>
          <span>Go to your dashboard</span>
          <SolidGlyph name="arrow-up-right" className="size-3.5 shrink-0 max-[360px]:hidden" />
        </a>
      }
    />
  );
}

/**
 * The hero's call to action, centred under the headline on the white hero: the button, then the real creators who
 * already have a page with an open spot beside them that starts sign-up too.
 */
export function HeroCta({ creators }: { creators: CreatorChip[] }) {
  return (
    <div id="early-access" className="flex scroll-mt-6 flex-col items-center">
      <StartButton />
      {creators.length > 0 && <CreatorsRow creators={creators} className="mt-5 md:mt-6" />}
    </div>
  );
}

/** Up to four real creators who already have a page, each linking to it, and the next spot: sign-up. */
function CreatorsRow({ creators, className = "" }: { creators: CreatorChip[]; className?: string }) {
  return (
    <div className={`isolate flex items-center -space-x-2.5 ${className}`}>
      {creators.slice(0, 4).map((c, i) => (
        <Link
          key={c.username}
          href={`/${c.username}`}
          title={c.displayName || c.username}
          aria-label={`Visit ${c.displayName || c.username}'s page`}
          className={`relative rounded-full transition-transform duration-200 hover:z-10 hover:-translate-y-1 focus-visible:z-10 focus-visible:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-iris motion-reduce:transform-none motion-reduce:transition-none ${i === 3 ? "max-[359px]:hidden" : ""}`}
        >
          <Avatar
            name={c.displayName || c.username}
            url={c.avatarUrl}
            imageSize={44}
            className="size-11 rounded-full! bg-white! text-xs text-iris ring-[3px] ring-white"
          />
        </Link>
      ))}
      {/* Signed-in visitors already have their spot. */}
      <SignedInSwitch
        signedOut={
          <a
            href="/api/auth/github"
            className="relative inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-iris/40 bg-lilac-soft pl-3.5 pr-4 text-[14px] font-semibold tracking-[-0.01em] text-iris-ink ring-[3px] ring-white transition-colors hover:border-iris hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-iris"
          >
            <SolidGlyph name="plus" className="size-3.5" />
            Next spot is yours
          </a>
        }
        signedIn={null}
      />
    </div>
  );
}
