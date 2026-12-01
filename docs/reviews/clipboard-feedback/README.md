# Clipboard failure feedback

This is a separate visual follow-up to the clipboard failure handling merged in
contributor PR #164. It updates the notification's presentation and recovery
controls while preserving the clipboard helper and successful-copy tracking.

The original notification in PR #164 was a narrow red bubble above the copy
control. The refined notification uses the site's paper, ink, lilac and iris
palette, a filled information icon, a short explanation, a retry action and a
dismiss control. Both copy controls share the same component.

The notification is rendered in a portal at the bottom of the viewport so cards
and clipped previews cannot hide it. It stays within narrow screens, announces
the failure without moving focus, and supports Escape, dismissal and keyboard
retry. Dismissal returns focus when invoked from the notification. Clicking or
focusing elsewhere also dismisses it. A failed copy does not change the text
button's width or record a badge copy.

## Screenshots

The before screenshots show PR #164 at
`e93bd94cad5975896021a362828affe7314c100b`, including its initial error message.
The after screenshots show the refined design. All captures use the actual local
dashboard and Stripe setup guide with synthetic account data.

| Control and viewport | Original notification | Refined notification |
| --- | --- | --- |
| Link field, 1440px | ![Original link field on desktop](before-field-1440.png) | ![Refined link field on desktop](after-field-1440.png) |
| Link field, 390px | ![Original link field on mobile](before-field-390.png) | ![Refined link field on mobile](after-field-390.png) |
| Text button, 1440px | ![Original text button on desktop](before-button-1440.png) | ![Refined text button on desktop](after-button-1440.png) |
| Text button, 390px | ![Original text button on mobile](before-button-390.png) | ![Refined text button on mobile](after-button-390.png) |

![Notification detail captured from the browser](feedback-detail.png)

## Validation

- Typecheck and typography checks passed.
- All 970 tests in 52 files passed, including clipboard failure/retry tests.
- Production build passed with the unreachable database URL
  `postgres://x:y@127.0.0.1:9/none`.
- Actual Chrome sessions at 320px, 390px, 768px and 1440px verified both controls:
  denied and unavailable clipboard, keyboard retry, pending rejection after a
  successful copy, dismissal, focus return, viewport bounds and no horizontal
  overflow. No browser runtime errors were recorded.
- A disposable local PostgreSQL database verified that failed badge copies
  record nothing and a successful retry records exactly one copy.

See [browser-results.json](browser-results.json) for viewport measurements and
the interaction report. Browser clipboard responses were controlled locally;
no production database, real account data or credentials were used. No new
dependency was added.
