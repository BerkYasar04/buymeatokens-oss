import type { KeyboardEvent } from "react";

/** The bar a key moves to, or null for keys the chart leaves alone. Stops at both ends instead of wrapping. */
export function nextBarIndex(key: string, index: number, count: number): number | null {
  if (count < 1) return null;
  switch (key) {
    case "ArrowRight":
      return Math.min(index + 1, count - 1);
    case "ArrowLeft":
      return Math.max(index - 1, 0);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** Key handler for a chart whose bars are buttons: arrow keys, Home and End move focus between them. */
export function moveBarFocus(e: KeyboardEvent<HTMLElement>) {
  // Alt+Left is the browser's Back, so any modifier means the key is not ours.
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const bars = Array.from(e.currentTarget.querySelectorAll("button"));
  const from = bars.indexOf(e.target as HTMLButtonElement);
  const to = from < 0 ? null : nextBarIndex(e.key, from, bars.length);
  if (to === null) return;
  e.preventDefault();
  bars[to].focus();
}
