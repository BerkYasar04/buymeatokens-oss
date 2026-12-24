"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { scanReadmesAction } from "./actions";

export function ReadmeScanForm({ repo }: { repo?: string }) {
  const [state, action, pending] = useActionState(scanReadmesAction, {});
  return (
    <form action={action} className="space-y-3">
      {repo ? <input type="hidden" name="repo" value={`https://github.com/${repo}`} /> : (
        <div>
          <label htmlFor="repositories" className="block text-sm font-semibold">GitHub repositories</label>
          <textarea id="repositories" name="repositories" rows={3} maxLength={20_000}
            placeholder="https://github.com/owner/repo" className="input mt-2 w-full" aria-describedby="repositories-help" />
          <p id="repositories-help" className="mt-2 text-sm text-muted">Add up to 100 public repository URLs, separated by newlines or commas. Leave empty to check the next batch.</p>
        </div>
      )}
      <div>
        <button disabled={pending} className="btn-line h-11 px-4 py-0 text-sm disabled:opacity-50">
          {pending ? "Checking…" : repo ? "Recheck" : "Queue and check"}
        </button>
        <FormMessage state={state} className="mt-2" />
      </div>
    </form>
  );
}
