import type { ReactNode } from "react";

/** The card a list shows when it has nothing: a title, one muted line and the way out (`children`). */
export function EmptyState({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="card mt-8 p-8 text-center sm:p-12">
      <p className="font-display text-xl font-semibold tracking-[-0.03em]">{title}</p>
      <p className="mt-2 text-sm text-muted">{hint}</p>
      <div className="mt-5 flex justify-center">{children}</div>
    </div>
  );
}
