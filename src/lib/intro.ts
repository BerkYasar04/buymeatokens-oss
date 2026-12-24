// The landing intro (src/components/preloader.tsx) plays on a visitor's first visit only. localStorage outlives the tab
// and the browser session, so new tabs and later visits skip it. The head script reads the flag before the first paint,
// so a returning visitor never sees the intro, not even for a frame; the preloader component reads it again after
// hydration.

export const INTRO_KEY = "bmt_intro_played";

/**
 * The inline script for <head>: `bmt-intro-seen` hides the preloader in CSS, and `bmt-ready` lets the hero reveal start
 * at once. When storage is blocked it does nothing, and the intro may play again on the next visit.
 */
export const INTRO_SCRIPT = `try{if(localStorage.getItem("${INTRO_KEY}")==="1")document.documentElement.classList.add("bmt-intro-seen","bmt-ready")}catch(e){}`;

/** Whether the intro already played: earlier in this document, or on a previous visit. */
export function introAlreadyPlayed(): boolean {
  if (document.documentElement.classList.contains("bmt-ready")) return true;
  try {
    return localStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
}

export function markIntroPlayed() {
  try {
    localStorage.setItem(INTRO_KEY, "1");
  } catch {
    // Storage blocked: the intro may play again on the next visit, which is fine.
  }
}
