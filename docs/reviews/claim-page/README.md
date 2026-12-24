# Claim page review — #194

New claims start with an empty public page address and offer the GitHub login and most-starred public non-fork repository as selectable suggestions. Terms and Privacy are accepted separately in dialogs; both documents and the age confirmation are required before claiming.

The link field shows suggestion buttons without the explanatory paragraph, suggestion heading or idle character-rule message. Checking, availability and validation messages appear after entering a name. The legal and tax acknowledgement sits below the age confirmation.

## Validation

- `npm run typecheck`: passed.
- `npm test`: 53 files, 986 tests passed, using in-memory PGlite.
- `npm run check:typography`: passed.
- `POSTGRES_URL=postgres://x:y@127.0.0.1:9/none npm run build`: passed. Expected connection-refused logs come from prerendered leaderboard pages using the intentionally unreachable database.
- Installed Chrome via Playwright: 320, 360, 390, 430, 768 and 1440px, with no horizontal overflow or browser runtime errors. Interaction results are in [browser-results.json](browser-results.json).

Browser checks used the actual form and legal-rendering components with synthetic creator data and repository suggestions in a temporary preview route. Availability requests were blocked; the real server actions and consent persistence were tested separately with Vitest/PGlite. The temporary route is not included in the change. Screenshots hide the development indicator.

A follow-up copy review at 1440px and 390px checked the removed text, retained suggestion buttons, acknowledgement position below age, working availability/error messages, and document acceptance. This pass used local fixture actions for availability; the refreshed screenshots reflect the final copy and order.

Verified partial-scroll locking, closing without accepting, resetting the scroll position on reopening, Escape and focus restoration, keyboard scrolling, accepting Privacy before Terms, short documents that fit, both consent fields in the form, age confirmation, empty-link blocking, suggestion selection, and existing claimed pages. The legal content comes from the canonical Markdown documents, rendered on the server.

The GitHub lookup uses [repository search sorted by stars](https://docs.github.com/en/rest/search/search#search-repositories), rather than sorting only the first 100 recently pushed repositories. It reuses the existing four-second timeout and one-hour cache; failure leaves manual entry and the GitHub login suggestion available. Existing name validation and availability checks still apply to suggestions.

## Screenshots

| View | Before | After |
| --- | --- | --- |
| Desktop, 1440px | ![Before, desktop](before-1440.png) | ![After, desktop](after-1440.png) |
| Mobile, 390px | ![Before, mobile](before-390.png) | ![After, mobile](after-390.png) |

| Terms dialog, desktop | Terms dialog, mobile | Both documents accepted |
| --- | --- | --- |
| ![Terms, desktop](terms-1440.png) | ![Terms, mobile](terms-390.png) | ![Accepted, mobile](accepted-390.png) |
