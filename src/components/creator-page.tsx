// The body of a creator's public page, from plain data. The page at /<username> renders it from the database;
// the page editor renders the same thing from unsaved form values as a preview, so the two can't drift apart.
// No hooks and no server-only imports, so it renders on the server and inside client components alike.

import type { ReactNode } from "react";
import { SupportForm } from "@/app/[username]/support-form";
import { Avatar } from "@/components/avatar";
import { GoalProgress, ProfileStat, ProjectCard, SocialLinks, SupportItem, TokenCount, TokenUse } from "@/components/creator-profile";
import { CreatorBadges } from "@/components/early-supporter-badge";
import { Glyph, SolidGlyph } from "@/components/glyph";
import { ProfileMarkdown } from "@/components/profile-markdown";
import { Reveal } from "@/components/reveal";
import { shortName } from "@/lib/format";
import type { RepoStats } from "@/lib/github";
import { tokenUseItems, type GoalPeriod } from "@/lib/profile";
import type { Socials } from "@/lib/socials";

export type PageSupporter = {
  id: string;
  name: string;
  units: number;
  message: string;
  at: number;
  reply: string | null;
  repliedAt: number | null;
  likedAt: number | null;
};

export type CreatorPageModel = {
  username: string;
  name: string;
  avatarUrl: string | null;
  bio: string;
  tokenUse: string;
  thankYou: string;
  projectUrl: string | null;
  projectName: string | null;
  socials: Socials;
  goal: { units: number; reached: number; period: GoalPeriod } | null;
  lifetimeFreeAt: number | null;
  contributor: boolean;
  stats: { units: number; supporters: number };
  repo: RepoStats | null;
  supporters: PageSupporter[];
  payments: { cardEnabled: boolean; paypalEnabled: boolean; usdcAddress: string | null; disabledReason: string | null };
};

/** The parts of the page the creator edits on the page itself (the page editor at /dashboard/settings). */
export const EDITABLE_PARTS = ["avatar", "name", "goal", "project", "about", "token-use", "links", "thank-you"] as const;
export type EditablePart = (typeof EDITABLE_PARTS)[number];
/** Wraps a part for editing; `content` is null where the page would show nothing. */
export type PageEditSlot = (part: EditablePart, content: ReactNode | null) => ReactNode;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-[28px]">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/**
 * Hero, the pinned goal and support card, then project, about, token use, links and supporters.
 * `owner` shows the like and reply buttons on supporters' messages; `preview` turns the pay buttons off.
 * `edit` (the page editor) wraps every editable part, empty ones included, and turns off the scroll reveal, so what's
 * typed shows at once. `pinned` keeps the goal and support card in view while the page scrolls (the editor lets go of
 * it while the goal's fields are open, so they never stick taller than the screen).
 */
export function CreatorPageBody({
  page,
  owner = false,
  preview = false,
  edit,
  pinned = true,
}: {
  page: CreatorPageModel;
  owner?: boolean;
  preview?: boolean;
  edit?: PageEditSlot;
  pinned?: boolean;
}) {
  const firstName = shortName(page.name) || page.name;
  // Don't repeat the GitHub description when the creator used it as their bio.
  const repo =
    page.repo && page.bio.trim() && page.repo.description.trim() === page.bio.trim() ? { ...page.repo, description: "" } : page.repo;
  const creator = { name: page.name, avatarUrl: page.avatarUrl };
  const reveal = (node: ReactNode, delay = 0) => (edit ? node : <Reveal delay={delay}>{node}</Reveal>);
  // A part: in the editor always (empty or not), on the page only when it has something to show.
  const part = (id: EditablePart, content: ReactNode | null, delay = 0) => (edit ? edit(id, content) : content ? reveal(content, delay) : null);
  const name = <h1 className="display text-[clamp(2rem,3vw,3rem)] [overflow-wrap:anywhere]">{page.name}.</h1>;
  const avatar = (
    <Avatar name={page.name} url={page.avatarUrl} className="size-20 rounded-[20px]! text-2xl max-[360px]:size-16 max-[360px]:rounded-2xl! max-[360px]:text-xl sm:size-32 sm:rounded-[26px]! sm:text-[32px]" />
  );

  // The editor draws a frame around each part, so there the parts get the room for one.
  return (
    <div
      className={`grid grid-cols-1 pt-8 md:pt-12 lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-[auto_1fr] lg:gap-x-16 xl:gap-x-24 ${edit ? "gap-16" : "gap-10"}`}
    >
      <section className="min-w-0 lg:col-start-1 lg:row-start-1">
        {reveal(
          <div className="flex items-center gap-4 sm:gap-6 lg:gap-4 xl:gap-6">
            {edit ? edit("avatar", avatar) : avatar}
            <div className="min-w-0">
              {edit ? edit("name", name) : name}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <TokenCount units={page.stats.units} label="AI tokens received" />
                <ProfileStat icon="users" value={page.stats.supporters} label={page.stats.supporters === 1 ? "supporter" : "supporters"} />
              </div>
              <div className="mt-2.5 empty:hidden">
                <CreatorBadges lifetimeFreeAt={page.lifetimeFreeAt} contributor={page.contributor} />
              </div>
            </div>
          </div>,
        )}
      </section>

      <aside className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {/* Pinned at the spot it starts in (header + top padding), so it stays put while the page scrolls. */}
        <div className={`${edit ? "space-y-12" : "space-y-4"} ${pinned ? "lg:sticky lg:top-8 lg:[@media(min-height:860px)]:top-[121px]" : ""}`}>
          {part("goal", page.goal ? <GoalProgress reached={page.goal.reached} goal={page.goal.units} period={page.goal.period} /> : null, 100)}
          {reveal(
            <SupportForm
              username={page.username}
              displayName={page.name}
              avatarUrl={page.avatarUrl}
              cardEnabled={page.payments.cardEnabled}
              paypalEnabled={page.payments.paypalEnabled}
              usdcAddress={page.payments.usdcAddress}
              disabledReason={page.payments.disabledReason}
              preview={preview}
            />,
            180,
          )}
        </div>
      </aside>

      <div className={`min-w-0 lg:col-start-1 lg:row-start-2 ${edit ? "space-y-16 sm:space-y-20" : "space-y-12"}`}>
        {part("project", page.projectUrl ? <ProjectCard url={page.projectUrl} name={page.projectName} stats={repo} /> : null)}
        {part(
          "about",
          page.bio.trim() ? (
            <Section title="About">
              <div className="text-lg leading-relaxed text-ink/85 [&_p]:text-justify">
                <ProfileMarkdown>{page.bio}</ProfileMarkdown>
              </div>
            </Section>
          ) : null,
        )}
        {part(
          "token-use",
          tokenUseItems(page.tokenUse).length ? (
            <Section title="Where the tokens go">
              <TokenUse text={page.tokenUse} className="sm:grid-cols-2" />
            </Section>
          ) : null,
        )}
        {part(
          "links",
          Object.values(page.socials).some(Boolean) ? (
            <Section title={`Find ${firstName} on`}>
              <SocialLinks socials={page.socials} appear={Boolean(edit)} />
            </Section>
          ) : null,
        )}

        {reveal(
          <section id="supporters" className="scroll-mt-8">
            <h2 className="text-2xl font-semibold leading-tight tracking-tight sm:text-[28px]">
              Supporters <span className="text-muted">{page.stats.supporters}</span>
            </h2>
            <div className="card-inset mt-4 rounded-[18px] border border-line bg-white">
              {/* No reveal of its own on the page: it shows with the supporters card around it. */}
              {(edit ?? ((_part: EditablePart, content: ReactNode | null) => content))(
                "thank-you",
                page.thankYou ? (
                // The creator's own words, with their face and name on it, so it can't pass for a message from the site.
                <div className="flex items-start gap-3 rounded-2xl border border-lilac/60 bg-lilac-soft/50 p-4 sm:p-5">
                  <Avatar name={page.name} url={page.avatarUrl} className="size-10 shrink-0 rounded-xl! text-sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-start gap-2 text-sm font-semibold leading-5 text-ink">
                      <SolidGlyph name="pin" className="mt-0.5 size-4 shrink-0 text-muted" />
                      <span>Pinned note from {firstName}</span>
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-ink/85 [overflow-wrap:anywhere]">{page.thankYou}</p>
                  </div>
                </div>
                ) : null,
              )}
              {page.supporters.length === 0 ? (
                <div className={`flex items-center gap-4 rounded-2xl bg-paper p-5 ${page.thankYou || edit ? "mt-5" : ""}`}>
                  <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-lilac text-ink">
                    <Glyph name="heart" strokeWidth={2} className="size-5" />
                  </span>
                  <div>
                    <p className="font-semibold">No supporters yet</p>
                    <p className="mt-0.5 text-sm text-muted">Be the first to fuel {firstName}&apos;s work.</p>
                  </div>
                </div>
              ) : (
                <ul className="-mb-2 divide-y divide-line">
                  {page.supporters.map((d) => (
                    <SupportItem
                      key={d.id}
                      name={d.name}
                      units={d.units}
                      message={d.message}
                      at={d.at}
                      thread={{
                        donationId: d.id,
                        reply: d.reply,
                        repliedAt: d.repliedAt,
                        liked: d.likedAt !== null,
                        creator,
                        owner: owner && !preview,
                      }}
                    />
                  ))}
                </ul>
              )}
            </div>
          </section>,
        )}
      </div>
    </div>
  );
}
