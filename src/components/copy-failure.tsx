"use client";

import { useEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { SolidGlyph } from "@/components/glyph";

/** Clipboard feedback lives above clipped previews and transformed cards, including on narrow screens. */
export function CopyFailure({ onRetry, onDismiss, triggerRef }: {
  onRetry: () => void;
  onDismiss: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const notice = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outside = (event: Event) => {
      const target = event.target as Node | null;
      if (target && !notice.current?.contains(target) && !triggerRef.current?.contains(target)) onDismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (notice.current?.contains(document.activeElement)) triggerRef.current?.focus();
        onDismiss();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [onDismiss, triggerRef]);

  return createPortal(
    <div ref={notice} role="alert" aria-atomic="true"
      className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[100] mx-auto max-w-sm rounded-2xl border border-line bg-white p-4 text-left text-ink shadow-[0_12px_44px_rgba(28,28,30,0.14)] sm:left-auto sm:right-6 sm:bottom-6 sm:mx-0 sm:w-96">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lilac-soft text-iris">
          <SolidGlyph name="info" className="size-5" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-sm font-semibold">Couldn&apos;t copy</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">Try again, or copy the text manually.</p>
        </div>
        <button type="button" aria-label="Dismiss copy error"
          onClick={() => { triggerRef.current?.focus(); onDismiss(); }}
          className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris">
          <SolidGlyph name="x" className="size-3" />
        </button>
      </div>
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={() => { triggerRef.current?.focus(); onRetry(); }}
          className="btn-iris h-9 px-4 py-0 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris">
          Try again
        </button>
      </div>
    </div>, document.body,
  );
}
