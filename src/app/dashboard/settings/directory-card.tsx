"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Message } from "@/components/form-message";
import { setDirectoryAction } from "../actions";

type Pick = { listed: boolean; category: string; language: string };

/** "List my project in the directory": saves at once, like the switches on the Account page. Opens inside its settings row. */
export function DirectoryCard({ initial, ready, categories, languages, onChange }: {
  initial: Pick;
  ready: boolean;
  categories: string[];
  languages: string[];
  /** Called with what was saved, so the row can show it. */
  onChange?: (saved: Pick) => void;
}) {
  const [saved, setSaved] = useState(initial);
  const [shown, setShown] = useOptimistic(saved);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const save = (next: Pick) =>
    start(async () => {
      setFailed(false);
      setShown(next);
      const result = await setDirectoryAction(next);
      if (result.ok) {
        setSaved(next);
        onChange?.(next);
      } else setFailed(true);
    });
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">List my project in the directory</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">
            Let people find your project in the public directory. On by default; you can unlist it any time.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={shown.listed}
          aria-label="List my project in the directory"
          disabled={pending}
          onClick={() => save({ ...shown, listed: !shown.listed })}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris disabled:cursor-wait ${
            shown.listed ? "bg-iris" : "bg-line"
          }`}
        >
          <span
            aria-hidden
            className={`inline-block size-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out ${
              shown.listed ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>
      <div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="dir-category" className="label">Category</label>
            <select id="dir-category" value={shown.category} disabled={pending} onChange={(e) => save({ ...shown, category: e.target.value })} className="field h-11 py-0">
              <option value="">None</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="dir-language" className="label">Main language</label>
            <select id="dir-language" value={shown.language} disabled={pending} onChange={(e) => save({ ...shown, language: e.target.value })} className="field h-11 py-0">
              <option value="">None</option>
              {languages.map((l) => <option key={l}>{l}</option>)}
            </select>
          </div>
        </div>
        {failed && <Message role="alert" className="mt-2">Not saved. Try again.</Message>}
      </div>
      {shown.listed && !ready && (
        <p className="text-xs text-muted">You will show up once your page has a project name or description and a payment method.</p>
      )}
    </div>
  );
}
