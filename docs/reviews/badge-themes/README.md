# Badge theme review

Captured from the real local dashboard using a synthetic development account and a
dedicated local PostgreSQL database. No payment methods or provider keys were connected.
The baseline is main at `7f61ef4`; the after images show PR #197 with Mist selected.

| Surface / viewport | Before | After |
| --- | --- | --- |
| Badge / 1440px | ![Before badge desktop](before-badge-1440.png) | ![After badge desktop](after-badge-1440.png) |
| Badge / 390px | ![Before badge mobile](before-badge-390.png) | ![After badge mobile](after-badge-390.png) |
| Website / 1440px | ![Before website desktop](before-website-1440.png) | ![After website desktop](after-website-1440.png) |
| Website / 390px | ![Before website mobile](before-website-390.png) | ![After website mobile](after-website-390.png) |

Chrome browser verification passed at 320px, 390px and 1440px:

- Four swatches before, seven after; Paper, Slate and Mist can each be selected.
- Each badge image requests the selected theme and loads successfully.
- The real widget script runs in the sandboxed preview, with the matching computed
  background for each new theme.
- Neither the theme groups nor the document overflow horizontally; no page errors.

Typecheck, typography, all 1011 tests and the safe production build passed.
