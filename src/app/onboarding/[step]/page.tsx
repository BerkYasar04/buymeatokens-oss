import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { StripeGuide } from "@/app/dashboard/stripe/stripe-guide";
import { LegalMarkdown } from "@/components/legal-document";
import { hasAccess } from "@/lib/access";
import { getApplicationForUser } from "@/lib/applications";
import { appUrl } from "@/lib/config";
import { mostStarredRepoName } from "@/lib/github";
import { getLegalDocument } from "@/lib/legal/documents";
import { storedStripeKeyLast4 } from "@/lib/payment-secrets";
import { canSearchProjectRepos, projectReposFor } from "@/lib/project-repos";
import { MOVED_STEPS, SETUP_STEPS, canOpenStep, isSetupSlug, previousSlug, resumePath, stepPath, type SetupSlug } from "@/lib/setup";
import { requireUser } from "@/lib/session";
import type { GlyphName } from "@/components/glyph";
import type { User } from "@/lib/users";
import { suggestUsername } from "@/lib/validation";
import { StepBody, StepHead } from "../step-head";
import { NameStep, PaymentsStep, ProjectStep, type StepNav } from "../step-forms";

type Props = { params: Promise<{ step: string }> };

// One short line each, so the card stays compact.
const COPY: Record<SetupSlug, { icon: GlyphName; title: string; intro: string }> = {
  name: { icon: "at-sign", title: "Claim your page", intro: "Pick your link and the name people see." },
  project: { icon: "folder-git", title: "Choose the project people will support", intro: "The repo your supporters are funding." },
  payments: { icon: "wallet", title: "Choose how you get paid", intro: "Money goes straight to you. We take 0%." },
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { step } = await params;
  const found = SETUP_STEPS.find((s) => s.slug === step);
  return { title: found ? `Set up your page · ${found.label}` : "Set up your page", robots: { index: false, follow: false } };
}

/** What goes in a step's form the first time: saved values, else the application, else GitHub. */
async function stepForm(step: SetupSlug, user: User, nav: StepNav, host: string): Promise<ReactNode> {
  const application = step === "project" ? await getApplicationForUser(user.id).catch(() => null) : null;

  switch (step) {
    case "name": {
      const repoName = !user.username && user.login && user.authId.startsWith("github:") ? await mostStarredRepoName(user.login) : null;
      const suggestions = [...new Set([suggestUsername(user.login), suggestUsername(repoName)].filter(Boolean))];
      return (
        <NameStep
          host={host}
          claimed={user.username}
          suggestions={suggestions}
          displayName={user.displayName}
          legalDocuments={user.username ? null : {
            terms: <LegalMarkdown newTabLinks>{getLegalDocument("terms").markdown}</LegalMarkdown>,
            privacy: <LegalMarkdown newTabLinks>{getLegalDocument("privacy").markdown}</LegalMarkdown>,
          }}
          nav={nav}
        />
      );
    }
    case "project": {
      const result = await projectReposFor(user);
      return (
        <ProjectStep
          defaultUrl={user.projectUrl ?? application?.projectUrl ?? ""}
          defaultName={user.projectName ?? application?.projectName ?? ""}
          repos={result.repos}
          searchEnabled={canSearchProjectRepos(user)}
          reposError={result.error ?? null}
          nav={nav}
        />
      );
    }
    case "payments":
      return (
        <PaymentsStep
          paypalEmail={user.paypalEmail}
          usdcAddress={user.usdcAddress}
          stripeMode={user.stripeKeyEnc ? user.stripeMode : null}
          stripeKeyLast4={storedStripeKeyLast4(user.stripeKeyEnc)}
          stripeGuide={<StripeGuide />}
          nav={nav}
        />
      );
  }
}

export default async function SetupStepPage({ params }: Props) {
  const { step } = await params;
  // A step the setup no longer has: finished creators go to the Settings field it moved to, the others carry on.
  if (Object.hasOwn(MOVED_STEPS, step)) {
    const user = await requireUser();
    redirect(user.setupDoneAt !== null ? MOVED_STEPS[step] : resumePath(user));
  }
  if (!isSetupSlug(step)) notFound();
  const user = await requireUser();
  if (!hasAccess(user)) redirect("/apply");
  if (!user.username && step !== "name") redirect(stepPath("name"));
  if (!canOpenStep(user, step)) redirect(resumePath(user));

  const previous = previousSlug(step);
  const nav: StepNav = {
    back: previous && user.username ? stepPath(previous) : null,
    finished: user.setupDoneAt !== null,
  };
  const copy = COPY[step];
  const form = await stepForm(step, user, nav, new URL(appUrl()).host);

  return (
    <StepBody key={step}>
      <StepHead icon={copy.icon} title={copy.title} intro={copy.intro} />
      {form}
    </StepBody>
  );
}
