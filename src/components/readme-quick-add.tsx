"use client";

import { startReadmeBadgeAction } from "@/app/readme-badge-actions";
import { MESSAGE_ACTION, Message } from "@/components/form-message";
import { GitHubIcon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import type { BadgeStyle, BadgeTheme } from "@/lib/badge-options";
import type { ReadmeBadgeNotice } from "@/lib/readme-badge";

/** How the last "Add to README" went, as the site's usual message, with a link to the commit or pull request. */
export function ReadmeBadgeMessage({ notice, className = "mt-2" }: { notice: ReadmeBadgeNotice; className?: string }) {
  return (
    <Message tone={notice.tone} role={notice.tone === "error" ? "alert" : "status"} className={className}>
      {notice.text}
      {notice.link && (
        <>
          {" "}
          <a href={notice.link.href} target="_blank" rel="noreferrer" className={MESSAGE_ACTION}>
            {notice.link.label}
          </a>
        </>
      )}
    </Message>
  );
}

/**
 * "Add to README" as a button: GitHub asks for access once, then the picked badge goes into the project's README (or a
 * pull request) and the creator comes back to `back`.
 */
export function ReadmeAddButton({
  style,
  theme,
  back,
  disabled = false,
}: {
  style: BadgeStyle;
  theme: BadgeTheme;
  back: "/onboarding/done" | "/dashboard" | "/dashboard/settings";
  disabled?: boolean;
}) {
  return (
    <form action={startReadmeBadgeAction}>
      <input type="hidden" name="style" value={style} />
      <input type="hidden" name="theme" value={theme} />
      <input type="hidden" name="back" value={back} />
      <SubmitButton disabled={disabled} pendingText="Opening GitHub…" className="btn-line h-10 shrink-0 gap-2 px-4 py-0 text-[13px]">
        <GitHubIcon className="size-4" />
        Add to README
      </SubmitButton>
    </form>
  );
}

/**
 * The quick way on the Page tab, under the project's fields: the support badge, where it goes, and one button. It adds
 * to the saved project, so while something on the page isn't saved yet it waits for Save.
 */
export function ReadmeQuickAdd({
  repo,
  badgeSrc,
  notice,
  unsaved,
}: {
  repo: string;
  badgeSrc: string;
  notice: ReadmeBadgeNotice | null;
  unsaved: boolean;
}) {
  return (
    <div id="readme-badge" className="scroll-mt-28">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-line bg-white px-4 py-3.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- the live badge, served by this site */}
        <img src={badgeSrc} alt="Your support badge" className="h-7 w-auto shrink-0" />
        <p className="min-w-0 flex-1 basis-48 text-[13px] leading-5 text-muted">
          {unsaved ? (
            "Save your changes first, then add the badge to your project's README."
          ) : (
            <>
              Add your badge to the README in <span className="font-semibold text-ink">{repo}</span> in one step.
            </>
          )}
        </p>
        <ReadmeAddButton style="button" theme="dark" back="/dashboard/settings" disabled={unsaved} />
      </div>
      {notice && <ReadmeBadgeMessage notice={notice} />}
    </div>
  );
}
