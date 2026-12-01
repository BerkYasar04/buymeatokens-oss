import { timeAgo } from "@/lib/format";
import type { CreatorReadmeSummary } from "@/lib/readme-status";

export function CreatorReadmeStatus({ check, setupDoneAt }: { check: CreatorReadmeSummary | null; setupDoneAt: number | null }) {
  if (setupDoneAt === null) return <p className="mt-2 text-sm text-muted">README: Waiting for setup</p>;
  const dueAt = check?.dueAt ?? setupDoneAt + 60 * 60 * 1000;
  const label = check?.status === "integrated" ? "Added"
    : check?.status === "not_integrated" ? "Not found"
    : check?.status === "check_failed" ? "Check failed · retry scheduled"
    : dueAt > Date.now() ? `Check in ${Math.max(1, Math.ceil((dueAt - Date.now()) / 60_000))}m`
    : check?.phase === "recent" ? "Checking recent repositories" : "Check queued";
  return (
    <div className="mt-3 space-y-1 text-sm">
      <p className="font-semibold">README: {label}</p>
      {check?.matchedRepo && <a href={`https://github.com/${check.matchedRepo}`} target="_blank" rel="noreferrer" className="block break-all text-iris hover:underline">{check.matchedRepo}</a>}
      {check?.completedAt !== null && check?.completedAt !== undefined && <p className="text-muted">Checked {timeAgo(check.completedAt)}</p>}
    </div>
  );
}
