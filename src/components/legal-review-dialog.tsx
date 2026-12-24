"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SolidGlyph } from "./glyph";

/** Native modal focus containment, with acceptance unlocked only after reaching the document's end. */
export function LegalReviewDialog({ title, children, onAccept, onClose }: {
  title: string;
  children: ReactNode;
  onAccept: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [reachedEnd, setReachedEnd] = useState(false);

  function checkEnd() {
    const el = viewport.current;
    if (el && el.clientHeight > 0 && el.scrollHeight - el.scrollTop - el.clientHeight <= 2) setReachedEnd(true);
  }

  useEffect(() => {
    const el = dialog.current!;
    const scroller = viewport.current!;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    scroller.scrollTop = 0;
    scroller.focus();
    checkEnd();
    // Also allow short documents and recheck when fonts, content or the viewport change size.
    const observer = new ResizeObserver(checkEnd);
    observer.observe(scroller);
    observer.observe(content.current!);
    return () => {
      observer.disconnect();
      el.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-hint`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[680px] overflow-hidden rounded-[20px] border border-line bg-white p-0 text-ink shadow-xl backdrop:bg-ink/45 backdrop:backdrop-blur-[2px] open:flex open:flex-col"
    >
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-7">
        <h2 id={`${id}-title`} className="font-display text-xl font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="grid size-10 shrink-0 place-items-center rounded-full text-muted transition hover:bg-paper hover:text-ink">
          <SolidGlyph name="x" />
        </button>
      </div>
      <div ref={viewport} tabIndex={0} role="region" aria-label={title} onScroll={checkEnd} className="min-h-0 max-h-[55dvh] overflow-y-auto overscroll-contain px-5 py-5 outline-offset-[-3px] sm:px-7">
        <div ref={content} className="[&_.legal-prose_h1]:text-2xl">{children}</div>
      </div>
      <div className="shrink-0 space-y-3 border-t border-line px-5 py-4 sm:px-7">
        <p id={`${id}-hint`} aria-live="polite" className="text-sm text-muted">
          {reachedEnd ? "You can now accept this document." : "Scroll to the end to accept this document."}
        </p>
        <button type="button" disabled={!reachedEnd} onClick={onAccept} className="btn-dark w-full">I have read and agree</button>
      </div>
    </dialog>,
    document.body,
  );
}
