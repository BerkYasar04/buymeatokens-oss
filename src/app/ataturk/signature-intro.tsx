"use client";

import { useEffect, useId, useState, type CSSProperties } from "react";
import { SIGNATURE_PATH } from "./signature-path";
import styles from "./tribute.module.css";

// Pen guides reveal the original archival outline through a mask. Only the
// authentic outline is painted, with a subtle rounded stroke for added weight.
const STROKES = [
  { d: "M7 189 115 71", start: 140, duration: 360 },
  { d: "M152 82 C151 92 122 112 90 128 C66 140 41 146 32 141 C23 137 56 125 72 125 C111 121 146 129 150 153 C160 182 123 207 98 194 C90 190 95 185 100 184", start: 400, duration: 650 },
  { d: "M163 149 165 144", start: 1030, duration: 80 },
  { d: "M183 162 C201 112 236 79 262 76 C290 66 274 98 259 114 C240 137 208 170 198 160 C184 147 201 117 220 103", start: 1080, duration: 530 },
  { d: "M285 80 C270 107 255 134 258 138 C264 146 313 84 337 47 C322 72 301 106 297 129 C307 124 333 99 345 89 C356 81 364 80 358 94 C351 108 340 118 334 114 C328 110 345 85 357 85 C366 82 352 108 356 108 C362 112 396 62 423 28 C414 46 388 84 390 96 C392 101 411 79 417 73 C414 82 411 93 415 91 C424 85 432 73 435 66 C431 78 427 87 431 83 C441 79 452 55 454 60 C454 64 453 75 452 76 C459 77 492 27 504 9", start: 1450, duration: 1000 },
  { d: "M288 93 C318 75 423 39 523 8", start: 2280, duration: 320 },
  { d: "M429 55 430 54 M437 55 438 54", start: 2440, duration: 90 },
  { d: "M505 30 C509 23 515 30 508 38 L491 56", start: 2510, duration: 160 },
  { d: "M478 77 483 59 C488 51 511 61 528 68 C548 76 564 92 566 104 C570 129 519 145 465 158 C401 175 327 189 300 188 C279 185 301 171 337 174", start: 2620, duration: 650 },
] as const;

type Phase = "loading" | "drawing" | "leaving" | "complete";

export function SignatureIntro() {
  const maskId = useId();
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<Phase>("loading");

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) {
      setPhase("complete");
      return;
    }

    setPhase("drawing");
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const complete = () => {
      if (cancelled) return;
      cancelled = true;
      timers.forEach(clearTimeout);
      setPhase("complete");
    };
    const onMotionChange = () => { if (motion.matches) complete(); };
    timers.push(setTimeout(() => {
      if (cancelled || motion.matches) return;
      setPhase("leaving");
      timers.push(setTimeout(complete, 650));
    }, 3550));
    motion.addEventListener("change", onMotionChange);

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      motion.removeEventListener("change", onMotionChange);
    };
  }, [run]);

  return (
    <>
      {phase !== "complete" && (
        <>
          <div className={styles.intro} data-phase={phase} aria-hidden="true">
            <svg className={styles.signatureArtwork} viewBox="0 0 572 205" width="572" height="205" fill="none" shapeRendering="geometricPrecision">
              <defs>
                <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="572" height="205">
                  {STROKES.map((stroke, index) => (
                    <path
                      key={index}
                      d={stroke.d}
                      pathLength={1}
                      stroke="white"
                      strokeWidth={12}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={styles.penStroke}
                      style={{ "--stroke-start": `${stroke.start}ms`, "--stroke-duration": `${stroke.duration}ms` } as CSSProperties}
                    />
                  ))}
                  <rect width="572" height="205" fill="white" className={styles.signatureSeal} />
                </mask>
              </defs>
              <path d={SIGNATURE_PATH} fill="currentColor" stroke="currentColor" strokeWidth={0.8} strokeLinecap="round" strokeLinejoin="round" mask={`url(#${maskId})`} />
            </svg>
          </div>
        </>
      )}
      <button className={styles.replay} type="button" disabled={phase !== "complete"} onClick={() => setRun((previous) => previous + 1)}>Replay signature</button>
    </>
  );
}
