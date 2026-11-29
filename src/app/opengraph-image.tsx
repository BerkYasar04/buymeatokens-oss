import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The link preview (Instagram, X, iMessage, Discord...). Without it, apps grab the first photo on the page,
// which was a creator's avatar.

export const alt = "buymeatokens: You ship the code. They cover the AI tokens.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#1c1c1e";
const LILAC = "#cdd2fb";
const IRIS = "#5b6cf2";
const MUTED = "#66666b";
const COIN_FACE = "#dfe3fd";

export default async function Image() {
  const [bold, semibold] = await Promise.all([
    readFile(join(process.cwd(), "assets/fonts/inter-tight-latin-700-normal.woff")),
    readFile(join(process.cwd(), "assets/fonts/inter-tight-latin-600-normal.woff")),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#ffffff",
          padding: "64px 72px",
          fontFamily: "Inter Tight",
          color: INK,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 18,
              background: INK,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="40" height="40" viewBox="0 0 16 16" fill="none">
              <path
                d="M5.5 4.75 2.25 8l3.25 3.25M10.5 4.75 13.75 8l-3.25 3.25M9 3.25 7 12.75"
                stroke="#ffffff"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: "-1.4px" }}>buymeatokens</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", fontSize: 84, fontWeight: 700, letterSpacing: "-4px", lineHeight: 1 }}>
          <div style={{ whiteSpace: "nowrap" }}>You ship the code.</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 8 }}>
            <div style={{ whiteSpace: "nowrap", flexShrink: 0 }}>They cover the</div>
            {/* The token coin from the homepage headline (TokenCoin in src/components/icons.tsx). */}
            <svg width="72" height="72" viewBox="0 0 64 64" style={{ flexShrink: 0, margin: "4px 18px 0 20px" }}>
              <circle cx="32" cy="35" r="26" fill={IRIS} />
              <circle cx="32" cy="30.5" r="26" fill={LILAC} />
              <circle cx="32" cy="30.5" r="20.5" fill={COIN_FACE} />
              <path
                d="M32 17.5C32.8 24.7 37.8 29.7 45 30.5C37.8 31.3 32.8 36.3 32 43.5C31.2 36.3 26.2 31.3 19 30.5C26.2 29.7 31.2 24.7 32 17.5Z"
                fill={INK}
              />
            </svg>
            <div style={{ color: IRIS, whiteSpace: "nowrap", flexShrink: 0 }}>AI tokens.</div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 28, fontWeight: 600 }}>
          <div style={{ color: MUTED, letterSpacing: "-0.4px" }}>A support page for developers who build with AI.</div>
          <div style={{ display: "flex", color: IRIS, letterSpacing: "-0.4px" }}>buymeatokens.com</div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Inter Tight", data: bold, weight: 700, style: "normal" },
        { name: "Inter Tight", data: semibold, weight: 600, style: "normal" },
      ],
    },
  );
}
