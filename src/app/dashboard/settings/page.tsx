import Link from "next/link";
import { ArrowUpRight } from "@/components/icons";
import { PageTitle } from "@/components/page-title";
import { aiDraftEnabled } from "@/lib/ai-draft";
import { appUrl } from "@/lib/config";
import { loadCreatorPage } from "@/lib/creator-page-data";
import { CATEGORIES, LANGUAGES, languageFromGitHub } from "@/lib/directory";
import { formatDate } from "@/lib/format";
import { topRepos } from "@/lib/github";
import { githubRepo } from "@/lib/profile";
import { readmeBadgeNotice } from "@/lib/readme-badge";
import { requireCreator } from "@/lib/session";
import {
  hasPaymentMethod,
  nextUsernameChangeAt,
  oldHandleRedirectsUntil,
  USERNAME_CHANGE_COOLDOWN_DAYS,
  USERNAME_REDIRECT_DAYS,
} from "@/lib/users";
import { PageEditor } from "./page-editor";
import { HiddenWhilePreviewing, PreviewScope } from "./preview-scope";
import { PageSettings } from "./settings-list";

/**
 * "Make it yours": the creator's real page, edited where each part sits (src/app/dashboard/settings/page-editor.tsx),
 * with the two settings that aren't on the page (its address and the directory listing) under it. Payments and the account have
 * their own tabs.
 */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCreator();
  const [repos, page] = await Promise.all([user.login ? topRepos(user.login) : Promise.resolve([]), loadCreatorPage(user)]);
  const nextChange = nextUsernameChangeAt(user);
  const redirectsUntil = oldHandleRedirectsUntil(user.usernameChangedAt);
  const host = new URL(appUrl()).host;
  // Back from "Add to README" (src/app/readme-badge-actions.ts), the answer shows under the project.
  const repo = githubRepo(user.projectUrl);
  const readme = repo ? { repo, badgeSrc: `/api/badge/${user.username}`, notice: readmeBadgeNotice(await searchParams, repo) } : null;

  return (
    <PreviewScope>
      <div className="space-y-10">
        <PageTitle eyebrow="Your page" title="Make it yours.">
          This is your page as supporters see it. Use a pencil or Add to change a part: it shows right away, and Save keeps it.
        </PageTitle>
        <section id="page-editor" aria-label="Your page" className="scroll-mt-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line pb-3 text-[13px] text-muted">
            <p>
              <span className="font-semibold text-ink">
                {host}/{user.username}
              </span>{" "}
              · paying is off in this preview
            </p>
            <Link href={`/${user.username}`} target="_blank" className="link-arrow text-[13px]">
              Open your page <ArrowUpRight className="size-3" />
            </Link>
          </div>
          <PageEditor saved={page} repos={repos} aiDrafts={aiDraftEnabled()} readme={readme} />
        </section>
        {/* What isn't on the page: under it, so the page comes first, and out of sight while the page is previewed. */}
        <HiddenWhilePreviewing className="space-y-10">
          <PageSettings
            address={{
              host,
              current: user.username,
              nextChange: nextChange === null ? null : formatDate(nextChange),
              redirectsUntil: redirectsUntil === null ? null : formatDate(redirectsUntil),
              cooldownDays: USERNAME_CHANGE_COOLDOWN_DAYS,
              redirectDays: USERNAME_REDIRECT_DAYS,
            }}
            directory={{
              categories: [...CATEGORIES],
              languages: [...LANGUAGES],
              initial: {
                listed: user.listedAt !== null,
                category: user.projectCategory ?? "",
                // Follows the linked repo until the creator picks a language.
                language: user.projectLanguage ?? languageFromGitHub(page.repo?.language),
              },
              ready: hasPaymentMethod(user) && Boolean(user.projectName?.trim() || user.bio.trim()),
            }}
          />
          <p className="text-[13px] text-muted">
            Your payment history and deleting your account are under{" "}
            <Link href="/dashboard/account" className="font-semibold text-ink underline underline-offset-4">
              Account
            </Link>
            .
          </p>
        </HiddenWhilePreviewing>
      </div>
    </PreviewScope>
  );
}
