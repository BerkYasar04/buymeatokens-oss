# Atatürk memorial

`/ataturk` opens with Atatürk’s signature being written, then reveals a high-resolution archival portrait.
The full passage about knowledge and science, translated into English, and a short dedication accompany it.
The quotation is set in three readable paragraphs. The page uses the site’s paper background,
ink colors, Inter typography and shared header and legal footer. All visitor-facing copy is in English.

Desktop places the uncropped portrait beside the name, full quotation and dedication. The layout fits
one viewport at widths of at least 1024px and heights of at least 600px. Narrower screens use a readable,
scrolling column, as requested by the owner. Very short desktop windows also retain scrolling so that
text is never clipped. Credits open above the footer without adding document height.

The English translation was compared with the supplied Turkish passage sentence by sentence. It uses
commas instead of dashes, consistent serial commas and the conventional quotation marks for a passage
spanning multiple paragraphs. The life dates are written as “1881 to 1938.”

The authentic signature is rendered as one inline SVG path, with its original path data unchanged and
a subtle 0.8-unit rounded stroke for fuller lines. Nine custom pen guides reveal the ink; a white
rectangle completes the mask without painting a second copy of the signature over its edges.
The drawing takes approximately
3.5 seconds, followed by a 650ms fade to the portrait. There is no skip control; visitors can replay it
after it finishes. Reduced-motion preferences show the portrait immediately; the memorial also works
with JavaScript disabled.

The photograph is a 2641 × 4043 image from the Spaarnestad Photo archive, preserved at its original
resolution and served responsively at quality 90. [Asset provenance](../../../public/ataturk/CREDITS.md).

## Opening animation

[Watch the signature animation and portrait reveal](signature-intro.webm).

![Atatürk’s original signature on the paper opening screen](signature-intro.png)

| Previous signature | Refined signature |
| --- | --- |
| ![Previous thinner signature](signature-before.png) | ![Fuller inline vector signature](signature-after.png) |

Signature comparisons show the complete shape at the same desktop size. The rendering was also
checked at 2x desktop and 3x mobile pixel densities.

## Desktop

| Before | After |
| --- | --- |
| ![The original 404 page on desktop](before-desktop.png) | ![Portrait, quotation and dedication on desktop](after-desktop.png) |

## Mobile

| Before | After |
| --- | --- |
| ![The original 404 page on mobile](before-mobile.png) | ![Portrait, quotation and dedication on mobile](after-mobile.png) |

Before images show the public `/ataturk` 404 page captured on 28 November 2026. After images and the
animation recording show the local production build. Desktop is 1440px; mobile is 390px.

## Validation

- `npm run typecheck`, `npm run check:typography` and `git diff --check` passed.
- `npm test`: 43 files, 866 tests passed.
- `POSTGRES_URL=postgres://x:y@127.0.0.1:9/none npm run build`: successful static `/ataturk` output.
- Chromium: no horizontal overflow at 320, 360, 375, 390, 430, 600, 700, 768, 820, 1024, 1280, 1440 and 1920px.
- Desktop: no vertical scrolling or overlapping content at 117 viewport sizes spanning 1024 to 1920px in width and 600 to 1080px in height.
- Full quotation and date label contain no dashes; all three paragraphs remain available on mobile and with JavaScript disabled.
- Verified progressive pen strokes, automatic reveal, keyboard replay and the absence of a skip control. Pointer input cannot pass through the intro and replay is disabled while it is playing.
- Verified reduced motion on first load and when enabled during the animation; switching it off does not restart the intro.
- Verified the memorial and native source disclosure work with JavaScript disabled.
- The inline signature needs no image request. Blocking `/ataturk/signature.svg` does not delay drawing or reveal; the original source remains available for provenance.
- Production page returns HTTP 200, hydrates and delivers the high-resolution portrait at quality 90 without browser errors.

No database is needed to view the page. The build used an unreachable local database URL in accordance
with `AGENTS.md`; database-backed discovery pages log expected connection-refused warnings.
