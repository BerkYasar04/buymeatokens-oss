import type { ReadmeIntegration } from "@/lib/readme-status";
import { README_LABELS } from "@/lib/readme-status";

/** Stored checks only: viewing a profile never consumes GitHub API quota. */
export function ReadmeIntegrationStatus({ integration }: { integration: ReadmeIntegration }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
      <p>Project README: <span className="font-semibold text-ink">{README_LABELS[integration.status]}</span></p>
      {integration.checkedAt !== null && (
        <time dateTime={new Date(integration.checkedAt).toISOString()}>
          Checked {new Date(integration.checkedAt).toISOString().slice(0, 10)}
        </time>
      )}
    </div>
  );
}
