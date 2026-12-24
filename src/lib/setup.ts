// The guided setup at /onboarding/<step>, in order. Shared by the server pages and the client stepper.
// `users.setup_progress` counts finished steps; `users.setup_done_at` is set when the last one is done.
// Creators who had a page before the guided setup existed are marked done by a one-time migration.
// The setup asks only for what a page needs before it can take support: its name, the project and a way to get paid,
// with payments last so the setup ends on the step that makes the page live. The description, token use, goal and links
// are added later in Settings; there is no price to set (src/lib/pricing.ts).

export const SETUP_STEPS = [
  { slug: "name", label: "Name" },
  { slug: "project", label: "Project" },
  { slug: "payments", label: "Payments" },
] as const;

export type SetupSlug = (typeof SETUP_STEPS)[number]["slug"];

type SetupState = { username: string | null; setupProgress: number; setupDoneAt: number | null };

const SETTINGS = "/dashboard/settings";

/** Steps the setup used to have, and the Settings field each one moved to. Old links land there, or resume the setup. */
export const MOVED_STEPS: Record<string, string> = {
  // The price is gone: every page uses 1M AI tokens = $1 (src/lib/pricing.ts).
  price: SETTINGS,
  description: `${SETTINGS}#about`,
  tokens: `${SETTINGS}#token-use`,
  goal: `${SETTINGS}#goal`,
  socials: `${SETTINGS}#links`,
};

export function stepIndex(slug: string): number {
  return SETUP_STEPS.findIndex((s) => s.slug === slug);
}

export function isSetupSlug(slug: string): slug is SetupSlug {
  return stepIndex(slug) !== -1;
}

export function stepPath(slug: SetupSlug | "done"): string {
  return `/onboarding/${slug}`;
}

/** Where "Continue" goes from a step. */
export function nextPath(slug: SetupSlug): string {
  const next = SETUP_STEPS[stepIndex(slug) + 1];
  return next ? stepPath(next.slug) : stepPath("done");
}

export function previousSlug(slug: SetupSlug): SetupSlug | null {
  return SETUP_STEPS[stepIndex(slug) - 1]?.slug ?? null;
}

/**
 * Steps finished so far. A claimed page name always counts; a finished setup counts as all of them. Until the setup is
 * marked done the last step stays open, also for a count saved while the setup had more steps.
 */
export function setupProgress(user: SetupState): number {
  if (!user.username) return 0;
  if (user.setupDoneAt !== null) return SETUP_STEPS.length;
  return Math.min(SETUP_STEPS.length - 1, Math.max(1, user.setupProgress));
}

/** A step can be opened once every step before it is finished (or skipped). */
export function canOpenStep(user: SetupState, slug: SetupSlug): boolean {
  return stepIndex(slug) <= setupProgress(user);
}

/** The first unfinished step, or the dashboard once setup is done. */
export function resumePath(user: SetupState): string {
  if (!user.username) return stepPath("name");
  if (user.setupDoneAt !== null) return "/dashboard";
  return stepPath(SETUP_STEPS[setupProgress(user)].slug);
}
