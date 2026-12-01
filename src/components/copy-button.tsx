"use client";

import { useState } from "react";
import { trackBadgeCopy } from "@/app/dashboard/badge-actions";
import { copyToClipboard } from "@/lib/clipboard";
import type { BadgeStyle } from "@/lib/creator-activity";

export function CopyButton({ value, label = "Copy", badgeStyle }: { value: string; label?: string; badgeStyle?: BadgeStyle }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);

  async function copy() {
    if (pending) return;
    setPending(true);
    setCopied(false);
    setFailed(false);
    const succeeded = await copyToClipboard(value);
    setPending(false);
    if (succeeded) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      if (badgeStyle) void trackBadgeCopy(badgeStyle).catch(() => {});
    } else {
      setFailed(true);
    }
  }

  return (
    <span className="relative inline-flex shrink-0">
      <button type="button" onClick={copy} disabled={pending} aria-busy={pending} className="btn-line shrink-0 px-4 py-2 text-xs">
        {copied ? "Copied" : failed ? "Try again" : label}
      </button>
      <span role="status" className="sr-only">{copied ? "Copied to clipboard." : ""}</span>
      {failed ? (
        <span role="alert" className="absolute right-0 bottom-full z-10 mb-2 w-56 rounded-lg border border-red-200 bg-white px-3 py-2 text-left text-sm text-red-800 shadow-sm">
          Couldn’t copy. Please try again.
        </span>
      ) : null}
    </span>
  );
}
