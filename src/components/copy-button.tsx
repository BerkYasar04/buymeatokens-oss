"use client";

import { useRef, useState } from "react";
import { trackBadgeCopy } from "@/app/dashboard/badge-actions";
import { CopyFailure } from "@/components/copy-failure";
import { copyToClipboard } from "@/lib/clipboard";
import type { BadgeCopyKind } from "@/lib/creator-activity";

export function CopyButton({ value, label = "Copy", badgeStyle }: { value: string; label?: string; badgeStyle?: BadgeCopyKind }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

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
    <span className="inline-flex shrink-0">
      <button ref={button} type="button" onClick={copy} disabled={pending} aria-busy={pending}
        className="btn-line shrink-0 px-4 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris">
        {copied ? "Copied" : label}
      </button>
      <span role="status" className="sr-only">{copied ? "Copied to clipboard." : ""}</span>
      {failed ? (
        <CopyFailure triggerRef={button} onRetry={() => void copy()} onDismiss={() => setFailed(false)} />
      ) : null}
    </span>
  );
}
