# 404 directory link review

The directory link navigates with Enter and keeps the real 404 response for an unknown URL.
At 320px, 390px and 1440px the page has no horizontal overflow.

The review found that the filled home button measured 52px and the outlined directory
button measured 54px. Both now have an explicit 56px height and zero vertical padding.

| Width | Before | After |
| --- | --- | --- |
| 1440px | ![Before desktop](before-1440.png) | ![After desktop](after-1440.png) |
| 390px | ![Before mobile](before-390.png) | ![After mobile](after-390.png) |

Captured from the real local Next.js application using synthetic routes, with no account
or payment data. Typecheck, typography policy, all 1001 tests and the safe production
build passed after the height correction.
