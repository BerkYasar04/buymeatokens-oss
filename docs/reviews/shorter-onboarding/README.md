# Shorter guided setup

The guided setup goes from eight steps to three: **Claim your page → Choose the project people will support → Choose
how you get paid**, then the summary. Creators stopped in the later, optional steps, and many skipped payments while
it was the second step, so the setup now asks only for what a page needs before it can take support.

- **Payments is the last step**, so the setup ends on the step that makes the page live. With a method connected the
  button reads **Finish**; with none, **Skip for now** still leads to the summary, whose first line links to
  **Connect a payment method**, and the dashboard keeps its "Set up payments" banner.
- **The rest moves to Settings**, which already edits all of it (including Write with AI): the price keeps its
  default, and the description, token use and thank-you note, goal and links are added there.
- **The summary ends on two buttons:** **Customize page** opens Settings, **Open page** the creator's page.
- **The project is a GitHub repository.** Other links (a video, a website) are refused, and flagged as soon as the
  creator leaves the field. Name suggestions sit beside their labels.
- **One message style site-wide.** Errors and results are a small filled icon and text, with no box, right under
  what they're about (`Message` in `src/components/form-message.tsx`); the boxed red/green notices and the payment
  forms' "Check your details." box are gone. The repo search error says Try again once, as its button, and a form's last answer goes as soon as
  the form is edited.
- **Enter on the project step checks the link.** It used to press **Skip**, so a wrong link looked accepted; now the
  creator stays on the step with the error under the field, and only a click on **Skip** skips.
- **Old step links keep working.** `/onboarding/price|description|tokens|goal|socials` resume the setup for creators
  who haven't finished it, and open the matching Settings section for everyone else.
- **Creators partway through keep their place** (one-time ledger migration `guided-setup-three-steps-v1`): anyone
  past the old project step resumes at payments, everyone else at the project step. Finished setups are untouched.
- The dashboard's setup bar has one segment per step, and its goal links open the goal section.

## The Page tab: edit the page on the page

Settings' Page tab now shows the creator's real page, drawn by the same component as `/<username>` with paying
switched off, and every part is edited where it sits.

- **Each part has a dashed outline and a pencil**, with room around it; an empty part is a dashed box drawn where that
  outline will be, with its title already where the part's heading goes, and **Add**, so filling a part moves nothing. Opening a part puts its fields under it, and the page shows every change at once.
- **One save bar.** As soon as anything differs from what's saved, a bar rises from the bottom with **Save**,
  **Preview** (the page exactly as visitors see it) and **Discard**; what a save did, or why it couldn't, is the site's
  usual message. A part's **Done** checks it the way the server
  will (`parseProfileForm`, shared by both) and folds it away; **Undo changes** puts one part back. After Save the
  editor keeps the new values on screen until the saved page arrives, so nothing flashes back. Leaving with unsaved
  changes asks first. The page address and directory listing, under the page, save on their own.
- **The name is typed over in place**, and the photo's camera opens a dialog to move and zoom the photo (drag, two
  fingers, wheel, slider or keyboard) before it shows; it uploads with Save as a 512px square
  (`user_avatars`, served from `/api/avatar/<id>`, kept across GitHub sign-ins).
- **Where the tokens go is a list** of up to 6 lines of up to 100 characters, one box each. Pages saved before keep
  their text; when one is edited, every line shows, the ones past the limits are flagged, and it saves once they fit.

Unchanged: the claim step with its separate Terms and Privacy review (#195), the project picker (#203), the payment
forms (#201, #204) and the consent dialog for creators who still have to accept the current Terms.

## Validation

- `npm run typecheck`, `npm run check:typography` and `npm test` (61 files, 1,052 tests) pass.
- New tests cover the three-step walk-through, going back, old step links, the summary's buttons, which button
  Enter presses on the project step, the migration on a pre-change schema (applied twice) and a count saved under the
  old steps. Six mutations of the new code (migration threshold, ledger id, done rule, step order, old-link lookup,
  Enter's default button) each make the suite fail.
- In a browser, real Enter key presses on the project step (link field and name field, desktop and phone) keep a
  YouTube link on the step with one message, a GitHub link and Enter go on to payments, and a Skip click still skips.
- `POSTGRES_URL=postgres://x:y@127.0.0.1:9/none next build --webpack` passes (this checkout links `node_modules`,
  which Turbopack can't follow; CI runs the default build).
- A production build served locally against a seeded throwaway database, with the migration applied on top of rows
  written under the old schema: claim → project → PayPal → **Finish** and claim → **Skip** → **Skip for now** were
  clicked through at 1440×900 and 390×844 with no console errors, and the resume and old-link redirects were checked
  over HTTP.

- The Page tab in a browser at 1440×900 and 390×844 with a fresh account, 37 checks each: no bar before a change; the
  name stays on one line while typed; six boxes at most, Enter and Backspace between them, 100 characters a line;
  Done keeps a broken link open with its message; Undo, Preview, Discard; frames at least 16px apart; a link away
  asks first; every frame for 3.5 s after Save shows the new values (the old ones flashed for 24 frames before the
  fix); a photo placed in the cropper is the square that's saved; the headings of About and Where the tokens go stay on the same pixel in every frame while the part fills in;
  the Saved line is the standard message; the public page shows the saved values and no editing marks. A page with older text (7 lines, one of 119 characters) shows all of it flagged and saves only once
  it fits.

## Screenshots

| Screen | Desktop (1440) | Mobile (390) |
| --- | --- | --- |
| Whole flow, before | [flow-before-1440.png](flow-before-1440.png) | [flow-before-390.png](flow-before-390.png) |
| Whole flow, after | [flow-after-1440.png](flow-after-1440.png) | [flow-after-390.png](flow-after-390.png) |
| Step 2, project | [2-project-after-1440.png](2-project-after-1440.png) | [2-project-after-390.png](2-project-after-390.png) |
| Step 3, payments, nothing connected | [3-payments-after-1440.png](3-payments-after-1440.png) | [3-payments-after-390.png](3-payments-after-390.png) |
| Step 3, payments, connected | [3-payments-connected-after-1440.png](3-payments-connected-after-1440.png) | [3-payments-connected-after-390.png](3-payments-connected-after-390.png) |
| Summary, not live yet | [4-done-ready-after-1440.png](4-done-ready-after-1440.png) | [4-done-ready-after-390.png](4-done-ready-after-390.png) |
| Dashboard setup bar | [Before](dashboard-unfinished-before-1440.png) / [After](dashboard-unfinished-after-1440.png) | [After](dashboard-unfinished-after-390.png) |

| Page tab, save bar up | [page-editor-bar-1440.png](page-editor-bar-1440.png) | [page-editor-bar-390.png](page-editor-bar-390.png) |
| Where the tokens go, open | [page-editor-token-list-1440.png](page-editor-token-list-1440.png) | [page-editor-token-list-390.png](page-editor-token-list-390.png) |
| Preview | [page-editor-preview-1440.png](page-editor-preview-1440.png) | [page-editor-preview-390.png](page-editor-preview-390.png) |
| Photo placing | [page-editor-photo-1440.png](page-editor-photo-1440.png) | [page-editor-photo-390.png](page-editor-photo-390.png) |

The claim step is unchanged and appears in both flow overviews.
