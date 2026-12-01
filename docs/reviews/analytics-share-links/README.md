# Analytics share links: X and LinkedIn

PR [#167](https://github.com/Renanuya/buymeatokens-oss/pull/167) adds X and LinkedIn
to the dashboard's ready-to-copy analytics links. The existing presets, custom
link normalization, clipboard handling and source classifier are unchanged.

## Screenshots

These are real Chrome captures of the actual `ShareLinks`, `CopyButton` and
social icon components in an isolated local component harness. The harness uses
the production build's CSS and fonts, the dashboard card's existing markup and
responsive width, and a synthetic `review-creator` username. It does not show a
signed-in dashboard. The unused badge-tracking server action is stubbed; it
throws if called. Clipboard operations and source classification are real.

Before uses `4cd04b38841c0b7b0e9b501a4962ac1390b34b15`; after uses PR head
`1eda7dc99791303e152c1fbc8588a755699716bb`.

| Viewport | Before | After |
| --- | --- | --- |
| Desktop, 1440px | ![Share links before, desktop](before-1440.png) | ![Share links after, desktop](after-1440.png) |
| Mobile, 390px | ![Share links before, mobile](before-390.png) | ![Share links after, mobile](after-390.png) |

## Validation

- `npm run typecheck` and `npm run check:typography` passed.
- All 970 tests in 52 files passed.
- `npm run build` passed with an unreachable loopback database URL and live
  email disabled. No production database or real credentials were used.
- At 320px, 390px, 768px and 1440px, with ordinary and long usernames, all five
  presets copied the exact expected URL using Chrome's clipboard. Each copied
  tag classified correctly and took precedence over a conflicting referrer.
- Custom labels still normalize, copy and clear correctly. Keyboard activation
  copies the LinkedIn link. Denying an X copy shows feedback; retry copies the
  correct X URL once clipboard access is restored.
- There was no horizontal overflow or browser runtime error. All rows retained
  their existing 60px height. The 1440px and 390px before/after captures were
  visually inspected.

See [browser-results.json](browser-results.json) for the viewport measurements
and interaction report. The review found no blocking correctness or security
issue in the two-line application change. No dependency or application-code
change was needed to complete the review.
