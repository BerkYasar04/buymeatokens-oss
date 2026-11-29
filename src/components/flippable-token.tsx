"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import styles from "./flippable-token.module.css";

const METALLIC_KEY = "bmt-token-metallic";
const RIM_SEGMENTS = Array.from({ length: 48 }, (_, index) => ({
  "--rim-angle": `${index * 7.5}deg`,
  "--rim-light": `${52 + Math.cos(index * Math.PI / 24) * 20}%`,
})) as CSSProperties[];

/** A little coin toss: once found, the rare metallic BMT token stays unlocked. */
export function FlippableToken() {
  const busy = useRef(false);
  const [back, setBack] = useState(false);
  const [flip, setFlip] = useState<{
    back: boolean; from: number; to: number; x: number; height: number; tilt: number; duration: number;
  } | null>(null);
  const [idle, setIdle] = useState<"hop" | "spin" | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    try {
      if (localStorage.getItem(METALLIC_KEY) === "1") setBack(true);
    } catch { /* The unlock still lasts for this visit if storage is unavailable. */ }
  }, []);

  useEffect(() => {
    if (flip || idle) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      if (!motion.matches) {
        timer = setTimeout(() => {
          if (document.hidden) schedule();
          else setIdle(Math.random() < 0.4 ? "spin" : "hop");
        }, 10000 + Math.random() * 5000);
      }
    }
    schedule();
    motion.addEventListener("change", schedule);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener("change", schedule);
    };
  }, [flip, idle]);

  function land(result: boolean) {
    setBack(result);
    setFlip(null);
    busy.current = false;
    setAnnouncement(result ? (back ? "Metallic BMT token." : "BMT! You found the rare metallic token.") : "AI token. Flip again!");
    if (result) {
      try { localStorage.setItem(METALLIC_KEY, "1"); } catch { /* Keep the in-memory unlock. */ }
    }
  }

  function toss() {
    if (busy.current) return;
    const result = back || Math.random() < 0.1;
    setIdle(null);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      land(result);
      return;
    }
    busy.current = true;
    setAnnouncement("");
    const turns = 3 + Math.floor(Math.random() * 4);
    const direction = Math.random() < 0.5 ? -1 : 1;
    setFlip({
      back: result,
      from: back ? 180 : 0,
      to: direction * turns * 360 + (result ? 180 : 0),
      x: (Math.random() - 0.5) * 1.1,
      height: 1.25 + Math.random() * 0.85,
      tilt: (Math.random() - 0.5) * 44,
      duration: 1250 + Math.random() * 400,
    });
  }

  const style = {
    "--flip-from": `${flip?.from ?? 0}deg`,
    "--flip-to": `${flip?.to ?? 0}deg`,
    "--rest-angle": back ? "180deg" : "0deg",
    "--toss-x": `${flip?.x ?? 0}em`,
    "--toss-height": `${-(flip?.height ?? 0)}em`,
    "--toss-tilt": `${flip?.tilt ?? 0}deg`,
    "--toss-duration": `${flip?.duration ?? 1450}ms`,
  } as CSSProperties;
  const surface = `${styles.surface} ${back ? `${styles.metallic} early-supporter-badge` : ""}`;

  return (
    <>
      <button
        type="button"
        className={styles.button}
        aria-label="Flip the BMT token"
        aria-disabled={Boolean(flip)}
        title="Flip the token"
        data-flipping={Boolean(flip)}
        data-idle={idle ?? "none"}
        data-face={back ? "bmt" : "spark"}
        onClick={toss}
        style={style}
      >
        <span
          className={styles.flight}
          onAnimationEnd={(event) => {
            if (event.target !== event.currentTarget) return;
            if (flip) land(flip.back);
            else setIdle(null);
          }}
        >
          <span
            className={styles.coin}
            aria-hidden="true"
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget && idle === "spin") setIdle(null);
            }}
          >
            {RIM_SEGMENTS.map((segment, index) => <span key={index} className={styles.rimSegment} style={segment} />)}
            <span className={styles.front}>
              <span className={surface}>
                <svg viewBox="18 16.5 28 28" className={styles.spark}>
                  <path d="M32 17.5C32.8 24.7 37.8 29.7 45 30.5C37.8 31.3 32.8 36.3 32 43.5C31.2 36.3 26.2 31.3 19 30.5C26.2 29.7 31.2 24.7 32 17.5Z" fill="currentColor" />
                </svg>
              </span>
            </span>
            <span className={styles.back}>
              <span className={surface}><span className={styles.mark}>BMT</span></span>
            </span>
          </span>
        </span>
      </button>
      <span role="status" className="sr-only">{announcement}</span>
    </>
  );
}
