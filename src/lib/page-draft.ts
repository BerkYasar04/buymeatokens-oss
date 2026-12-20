import type { CreatorPageModel } from "@/components/creator-page";
import type { RepoStats } from "./github";
import { githubRepo, hasProjectNameText, normalizeProjectUrl, projectNameFromUrl, type GoalPeriod } from "./profile";
import type { Socials } from "./socials";
import type { ProfileUpdate } from "./users";

/** What the page editor's open parts hold, unsaved; a missing key is a part nobody is editing. */
export type PageDraft = {
  /** A photo picked in the editor, shown from the browser while it uploads. */
  avatarUrl?: string;
  name?: string;
  project?: { url: string; name: string };
  bio?: string;
  tokenUse?: string;
  thankYou?: string;
  goal?: { units: number | null; period: GoalPeriod };
  socials?: Socials;
};

/**
 * The saved page with the unsaved parts on top, for the editor to render as the real page. A value that couldn't be
 * saved as typed (an empty name, a link that isn't a GitHub repo) shows what's saved instead. `typedRepoStats` are
 * GitHub's numbers for a project link typed in the editor, when they've been fetched.
 */
export function draftPage(saved: CreatorPageModel, draft: PageDraft, typedRepoStats: RepoStats | null = null): CreatorPageModel {
  const page: CreatorPageModel = { ...saved };
  if (draft.avatarUrl) page.avatarUrl = draft.avatarUrl;
  if (draft.name !== undefined) page.name = draft.name.trim() || saved.name;
  if (draft.project) {
    const link = normalizeProjectUrl(draft.project.url);
    if ("url" in link) {
      if (!link.url) {
        page.projectUrl = null;
        page.projectName = null;
        page.repo = null;
      } else {
        const sameRepo = Boolean(saved.projectUrl) && githubRepo(saved.projectUrl)?.toLowerCase() === githubRepo(link.url)?.toLowerCase();
        page.projectUrl = link.url;
        page.projectName = hasProjectNameText(draft.project.name) ? draft.project.name.trim() : projectNameFromUrl(link.url);
        page.repo = sameRepo ? saved.repo : typedRepoStats;
      }
    }
  }
  if (draft.bio !== undefined) page.bio = draft.bio;
  if (draft.tokenUse !== undefined) page.tokenUse = draft.tokenUse;
  if (draft.thankYou !== undefined) page.thankYou = draft.thankYou.trim();
  if (draft.goal) {
    page.goal = draft.goal.units ? { units: draft.goal.units, reached: saved.goal?.reached ?? 0, period: draft.goal.period } : null;
  }
  if (draft.socials) page.socials = draft.socials;
  return page;
}

/** What a save sent, read the way the server reads it, and the photo it stored. */
export type SavedChanges = { update: ProfileUpdate; avatarUrl: string | null };

const sortedSocials = (socials: Socials) =>
  JSON.stringify(Object.entries(socials).filter(([, url]) => url).sort(([a], [b]) => a.localeCompare(b)));

/**
 * Whether the page from the server already shows a save. The editor keeps showing the unsaved values until it does,
 * so nothing on the page flashes back to how it was while the saved page is on its way.
 */
export function pageShowsSave(page: CreatorPageModel, changes: SavedChanges): boolean {
  const u = changes.update;
  return (
    (!changes.avatarUrl || page.avatarUrl === changes.avatarUrl) &&
    (u.displayName === undefined || page.name === u.displayName) &&
    (u.bio === undefined || page.bio === u.bio) &&
    (u.tokenUse === undefined || page.tokenUse === u.tokenUse) &&
    (u.thankYou === undefined || page.thankYou === u.thankYou) &&
    (u.projectUrl === undefined || (page.projectUrl ?? null) === u.projectUrl) &&
    (u.goalUnits === undefined || (page.goal?.units ?? null) === u.goalUnits) &&
    (u.socials === undefined || sortedSocials(page.socials) === sortedSocials(u.socials))
  );
}

/** One part's form as the editor holds it: as it opened, as it reads now, and as the save sent it (a part the save didn't send has no `sent`). */
export type FormRevision<P extends string = string> = { part: P; key: keyof PageDraft; first: string; now: string; sent?: string };

/** What the editor's name draft holds for a name typed against `base`: nothing when it is empty or is `base` itself. */
export function keptName(typed: string, base: string): string | undefined {
  return typed.trim() && typed.trim() !== base ? typed : undefined;
}

/**
 * What a typed name is compared with by `keptName`: the saved name, or nothing while a save is on its way. Typing the
 * old saved name again after sending a new one is a change to save, so it stays a draft, and `settleSave` sorts it
 * against what was sent once the response is in.
 */
export const nameBase = (saved: string, saving: boolean): string => (saving ? "" : saved);

/**
 * Merges a save's response with what is on the page by now. A part whose fields still read as they were sent is saved
 * and goes back to the saved page; one edited since stays as typed, unsaved, measured from what was sent. `name` is the
 * name the save sent and the name draft as it is now; `photo` is the photo the save sent (none for a text-only save)
 * and the one picked now: a different one stays picked, unsaved.
 */
export function settleSave<P extends string>(
  draft: PageDraft,
  forms: FormRevision<P>[],
  name: { sent: string; typed: string | undefined },
  photo: { sent: unknown; now: unknown } = { sent: null, now: null },
): { draft: PageDraft; cleared: P[]; rebased: P[]; keepPhoto: boolean; unsaved: boolean } {
  const next = { ...draft };
  const cleared: P[] = [];
  const rebased: P[] = [];
  const keepPhoto = photo.now !== null && photo.now !== photo.sent;
  let unsaved = keepPhoto;
  for (const { part, key, first, now, sent } of forms) {
    if (sent === undefined) unsaved ||= now !== first;
    else if (now === sent) {
      delete next[key];
      cleared.push(part);
    } else {
      rebased.push(part);
      unsaved = true;
    }
  }
  const typed = name.typed?.trim();
  if (typed === name.sent) delete next.name;
  else if (typed) unsaved = true;
  return { draft: next, cleared, rebased, keepPhoto, unsaved };
}
