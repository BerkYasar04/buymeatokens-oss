"use client";

import { useEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { MESSAGE_ACTION, Message } from "@/components/form-message";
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
      className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[100] mx-auto flex max-w-sm items-start gap-2 rounded-2xl border border-line bg-white py-2.5 pl-4 pr-2 text-left shadow-[0_12px_44px_rgba(28,28,30,0.14)] sm:left-auto sm:right-6 sm:bottom-6 sm:mx-0 sm:w-96">
      <Message className="flex-1 py-1.5">
        Couldn&apos;t copy.{" "}
        <button type="button" onClick={() => { triggerRef.current?.focus(); onRetry(); }} className={MESSAGE_ACTION}>
          Try again
        </button>{" "}
        or copy the text by hand.
      </Message>
      <button type="button" aria-label="Dismiss copy error"
        onClick={() => { triggerRef.current?.focus(); onDismiss(); }}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris">
        <SolidGlyph name="x" className="size-3" />
      </button>
    </div>, document.body,
  );
}
