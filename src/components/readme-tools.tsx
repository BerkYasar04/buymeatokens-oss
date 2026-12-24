"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { BadgeBuilder } from "@/components/badge-builder";
import type { ReadmeBadgeNotice } from "@/lib/readme-badge";
import { nextTabIndex } from "@/lib/tab-keys";
import { WallBuilder } from "@/components/wall-builder";
import { WebsiteBuilder } from "@/components/website-builder";

type Tab = "badge" | "wall" | "website";

const TABS: { key: Tab; label: string; hash: string }[] = [
  { key: "badge", label: "Badge", hash: "#readme-badge" },
  { key: "wall", label: "Supporter wall", hash: "#supporter-wall" },
  { key: "website", label: "Website", hash: "#website-button" },
];

/**
 * What brings people to the creator's page, as three tabs: the README badge, the README supporter wall and a button
 * for their own website. `/dashboard#supporter-wall` and `#website-button` open their tab.
 */
export function ReadmeTools({
  username,
  pageUrl,
  base,
  hasGoal,
  repo = null,
  notice = null,
}: {
  username: string;
  pageUrl: string;
  base: string;
  hasGoal: boolean;
  /** The creator's GitHub project, for "Add to README". */
  repo?: string | null;
  notice?: ReadmeBadgeNotice | null;
}) {
  const [tab, setTab] = useState<Tab>("badge");

  useEffect(() => {
    const fromHash = () => {
      const match = TABS.find((t) => t.hash === window.location.hash);
      if (match) setTab(match.key);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  // Arrows, Home and End select the tab and move focus to it; the other tabs are skipped by Tab.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to = nextTabIndex(e.key, TABS.findIndex((t) => t.key === tab), TABS.length);
    if (to === null) return;
    e.preventDefault();
    setTab(TABS[to].key);
    document.getElementById(`readme-tab-${TABS[to].key}`)?.focus();
  };

  return (
    <div className="mt-3 flex flex-1 flex-col">
      <div role="tablist" aria-label="Ways to get found" onKeyDown={onKeyDown} className="flex gap-5 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`readme-tab-${t.key}`}
            aria-selected={tab === t.key}
            // Only the open panel is mounted, so only its tab can point at it.
            aria-controls={tab === t.key ? `readme-panel-${t.key}` : undefined}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => setTab(t.key)}
            className={`-mb-px whitespace-nowrap border-b-2 pb-2.5 text-[13px] font-semibold transition ${
              tab === t.key ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`readme-panel-${tab}`}
        aria-labelledby={`readme-tab-${tab}`}
        key={tab}
        className="rise-in mt-4 flex flex-1 flex-col"
      >
        {tab === "badge" && (
          <BadgeBuilder username={username} base={base} hasGoal={hasGoal} repo={repo} back="/dashboard" notice={notice} className="flex flex-1 flex-col" />
        )}
        {tab === "wall" && <WallBuilder username={username} pageUrl={pageUrl} base={base} />}
        {tab === "website" && <WebsiteBuilder username={username} pageUrl={pageUrl} base={base} />}
      </div>
    </div>
  );
}
