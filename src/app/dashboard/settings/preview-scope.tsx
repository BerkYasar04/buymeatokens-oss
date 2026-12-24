"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type Scope = { previewing: boolean; setPreviewing: (on: boolean) => void };

const PreviewContext = createContext<Scope | null>(null);

/** Shares the page editor's Preview with the rest of the Page tab, so the tab can hide what isn't on the page. */
export function PreviewScope({ children }: { children: ReactNode }) {
  const [previewing, setPreviewing] = useState(false);
  return <PreviewContext.Provider value={{ previewing, setPreviewing }}>{children}</PreviewContext.Provider>;
}

/**
 * What the Page tab shows that visitors never see (the address and directory settings, the Account line). Hidden
 * while previewing, so the preview is only the page as it will look.
 */
export function HiddenWhilePreviewing({ children, className = "" }: { children: ReactNode; className?: string }) {
  const scope = useContext(PreviewContext);
  return (
    <div hidden={scope?.previewing} className={className}>
      {children}
    </div>
  );
}

/** The editor's Preview switch: the Page tab's when the editor is inside a PreviewScope, its own otherwise. */
export function usePreviewing(): [boolean, (on: boolean) => void] {
  const scope = useContext(PreviewContext);
  const own = useState(false);
  return scope ? [scope.previewing, scope.setPreviewing] : own;
}
