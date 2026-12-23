"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { CreatorPageBody, EDITABLE_PARTS, type CreatorPageModel, type EditablePart } from "@/components/creator-page";
import { RestingGoal } from "@/components/creator-profile";
import { Message } from "@/components/form-message";
import { SolidGlyph, Spinner } from "@/components/glyph";
import styles from "@/components/payment-feedback.module.css";
import {
  DescriptionField,
  GOAL_START_UNITS,
  GoalField,
  ProjectFields,
  RestingThankYou,
  SocialFields,
  ThankYouField,
  TokenUseField,
} from "@/components/profile-fields";
import { ReadmeQuickAdd } from "@/components/readme-quick-add";
import { shortName } from "@/lib/format";
import type { RepoStats, RepoSuggestion } from "@/lib/github";
import { draftPage, keptName, nameBase, pageShowsSave, settleSave, type PageDraft, type SavedChanges } from "@/lib/page-draft";
import { githubRepo, hasProjectNameText, normalizeProjectUrl, type GoalPeriod } from "@/lib/profile";
import { DISPLAY_NAME_MAX_LENGTH, parseProfileForm } from "@/lib/profile-form";
import type { ReadmeBadgeNotice } from "@/lib/readme-badge";
import { updateProfileAction } from "../actions";
import { uploadAvatarAction } from "./avatar-actions";
import { guardHistory } from "@/lib/history-guard";
import { PhotoCropper } from "./photo-cropper";
import { previewRepoStatsAction } from "./preview-actions";
import { usePreviewing } from "./preview-scope";

// The parts with fields that open under them (the photo and the name are edited where they are).
type FieldPart = Exclude<EditablePart, "avatar" | "name">;

const TITLES: Record<FieldPart, string> = {
  goal: "Token goal",
  project: "Project",
  about: "About",
  "token-use": "Where the tokens go",
  links: "Links",
  "thank-you": "Thank-you note",
};

const HINTS: Record<FieldPart, string> = {
  goal: "A target with a progress bar, once or every month.",
  project: "The GitHub repo people support.",
  about: "A few lines about what you're building.",
  "token-use": "What the AI tokens pay for.",
  links: "Your other profiles and your site.",
  "thank-you": "A note pinned above your supporters.",
};

// Which draft key each part fills.
const KEY: Record<FieldPart, keyof PageDraft> = {
  goal: "goal",
  project: "project",
  about: "bio",
  "token-use": "tokenUse",
  links: "socials",
  "thank-you": "thankYou",
};

const isPart = (value: string): value is EditablePart => (EDITABLE_PARTS as readonly string[]).includes(value);

/** A form's values as one string, to tell whether anything in it differs from how it opened. */
const formValues = (form: HTMLFormElement) =>
  JSON.stringify([...new FormData(form).entries()].map(([name, value]) => [name, typeof value === "string" ? value : value.name]));

/**
 * Whether a part's form can be put away and saved: the browser's checks first (each field shows its own message),
 * then the same reading the server does. Returns the problem to show under the fields, "" when a field already shows
 * it, or null when the part is fine.
 */
function problemIn(form: HTMLFormElement): string | null {
  if (!form.checkValidity()) {
    form.querySelector<HTMLElement>(":invalid")?.focus();
    return "";
  }
  const parsed = parseProfileForm(new FormData(form));
  if (!("error" in parsed)) return null;
  const flagged = form.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (flagged) {
    flagged.focus();
    return "";
  }
  return parsed.error;
}

/** Loads an image into the browser's cache, so an <img> switched to it shows it at once instead of a blank. */
function preloadImage(url: string): Promise<void> {
  return new Promise((resolve) => {
    const image = new Image();
    const done = () => resolve();
    image.onload = done;
    image.onerror = done;
    image.src = url;
    image.decode().then(done, done);
    setTimeout(done, 4000);
  });
}

/**
 * Children that change size glide to it instead of jumping: a link card added, a line typed, a part opened. The box
 * only clips while it moves, so shadows and focus rings show the rest of the time.
 */
function Smooth({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let last = content.offsetHeight;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Resize callbacks run before paint, so the old height is back in place before the new one is ever drawn.
    const observer = new ResizeObserver(() => {
      const next = content.offsetHeight;
      if (next === last) return;
      box.style.transition = "none";
      // Cut below (where the height moves), not at the sides or top, where an empty part's box reaches out.
      box.style.clipPath = "inset(-32px -32px -28px -32px)";
      box.style.height = `${box.style.height ? box.getBoundingClientRect().height : last}px`;
      void box.offsetHeight;
      box.style.transition = "height 320ms cubic-bezier(0.2, 0.7, 0.2, 1)";
      box.style.height = `${next}px`;
      last = next;
      clearTimeout(timer);
      timer = setTimeout(() => {
        box.style.transition = "";
        box.style.height = "";
        box.style.clipPath = "";
      }, 340);
    });
    observer.observe(content);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);
  return (
    <div ref={outer}>
      <div ref={inner}>{children}</div>
    </div>
  );
}

/** What an empty part's own Add button is given: it opens the part. */
type AddButtonProps = { id: string; onClick: () => void; "aria-expanded": boolean; label: string };

/** Add under the empty thank-you note, where Done comes in once it opens. */
function AddUnder({ label, ...button }: AddButtonProps) {
  return (
    <div className="mt-3 flex justify-end">
      <button
        type="button"
        {...button}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-iris/30 bg-white px-3.5 text-[13px] font-semibold text-iris outline-none transition hover:border-iris focus-visible:border-iris"
      >
        <SolidGlyph name="plus" className="size-3" />
        Add<span className="sr-only"> {label}</span>
      </button>
    </div>
  );
}

/** Add on the empty goal card, where its percent shows once there's a goal: the same height, so nothing moves. */
function AddOnCard({ label, ...button }: AddButtonProps) {
  return (
    <button
      type="button"
      {...button}
      className="relative inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink outline-none transition hover:bg-lilac focus-visible:ring-2 focus-visible:ring-fuel"
    >
      <SolidGlyph name="plus" className="size-2.5" />
      Add<span className="sr-only"> {label}</span>
    </button>
  );
}

/**
 * The small "Edit" label of a part, sitting on the top line of its outline like a legend. Where there's a mouse it
 * shows with the outline on hover or keyboard focus; on touch screens, which can't hover, it stays, quietly.
 */
const EDIT_CHIP =
  "z-10 inline-flex h-7 items-center gap-1.5 rounded-full border border-iris/25 bg-white px-2.5 text-[12px] font-semibold text-iris shadow-[0_4px_12px_-6px_rgba(28,28,30,0.25)] transition-[opacity,border-color] duration-200 hover:border-iris focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/part:opacity-100 [@media(hover:hover)]:group-has-[:focus-visible]/part:opacity-100";

/**
 * A part of the page as the editor shows it, in the brand's iris. Filled: the part inside a dashed outline with room
 * around it, and a pencil on its corner. Empty: a dashed box with the part's title at its real size, what goes there,
 * and Add. Open: the part as it will look, live, with its fields folding open under it. Fields with unsaved changes
 * stay in the page (folded away) until they're saved or discarded, so nothing typed is lost by closing a part.
 */
function EditFrame({
  part,
  title,
  content,
  editing,
  keep,
  onEdit,
  children,
  after = null,
  inCard = false,
  inline = false,
  emptyLook = null,
}: {
  part: FieldPart;
  /** The heading the part has on the page, where it has one ("About"), shown at that size in the empty box. */
  title: { text: string; real: boolean };
  content: ReactNode | null;
  editing: boolean;
  keep: boolean;
  onEdit: () => void;
  children: ReactNode;
  /** Shown under the fields, outside their form (the project's "Add to README"). */
  after?: ReactNode;
  /** The part sits inside a card (the thank-you note): its outline stays close and its Edit label inside it. */
  inCard?: boolean;
  /** Written where it shows (About, the thank-you note): the fields take the part's place instead of opening under it. */
  inline?: boolean;
  /**
   * How the empty part looks instead of its title and hint: the part itself, empty (the goal's dark card, the pinned
   * note with its example faint), with its Add button placed where it fits.
   */
  emptyLook?: ((add: AddButtonProps) => ReactNode) | null;
}) {
  const frame = useRef<HTMLDivElement>(null);
  // Whether the part has swapped between its empty box and its content since the page showed: only a swap fades in.
  const shown = content ? "part" : "empty";
  const lastShown = useRef(shown);
  const swapped = useRef(false);
  if (lastShown.current !== shown) {
    lastShown.current = shown;
    swapped.current = true;
  }
  const show = editing || keep;
  const [mounted, setMounted] = useState(show);
  useEffect(() => {
    if (show) {
      setMounted(true);
      return;
    }
    // Folded away first, then gone, so the next open starts from what's saved.
    const timer = setTimeout(() => setMounted(false), 480);
    return () => clearTimeout(timer);
  }, [show]);
  // Where the part stood on the screen when it was clicked open, before anything moved.
  const openedAt = useRef<number | null>(null);
  const startEdit = () => {
    openedAt.current = frame.current?.getBoundingClientRect().top ?? null;
    onEdit();
  };
  // Before the open is first drawn, the page is put back so the part is where it was clicked: the goal's column lets
  // go of the screen while the goal is open (so it never sticks taller than the screen), which would otherwise throw
  // the goal back to the page's top when it's opened further down.
  useLayoutEffect(() => {
    const el = frame.current;
    if (!editing || !el || openedAt.current === null) return;
    const off = el.getBoundingClientRect().top - openedAt.current;
    if (Math.abs(off) >= 1) window.scrollBy({ top: off, behavior: "instant" });
  }, [editing]);
  useEffect(() => {
    if (!editing) return;
    const el = frame.current;
    // The first thing to type in that shows, or the picked option (the goal's amount), never the goal's "Other" box.
    const focus = setTimeout(() => {
      const fields = el?.querySelectorAll<HTMLElement>('textarea, input:not([type=hidden]):not([inputmode=numeric]), [aria-pressed="true"]');
      [...(fields ?? [])].find((field) => field.getClientRects().length && !field.hasAttribute("aria-hidden"))?.focus({ preventScroll: true });
    }, 60);
    const start = openedAt.current;
    openedAt.current = null;
    // Opened from a link (#goal), the page scrolls to the part on its own.
    if (!el || start === null) return () => clearTimeout(focus);

    // A part opens where it was clicked: it stays put on the screen while it grows, and moves (in the same movement)
    // only as far as it takes for its end, Done, to clear the save bar.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let t0 = 0;
    let by = 0;
    let pinned = false;
    let asked = 0;
    let last = start;
    const step = (now: number) => {
      if (!t0) {
        t0 = now;
        // Its full height once open, known from the start: the part's content, and its fields as they'll stand unfolded.
        const content = el.firstElementChild?.firstElementChild as HTMLElement | null | undefined;
        const panel = el.querySelector<HTMLElement>(":scope > .expand > div");
        const height = (content?.offsetHeight ?? 0) + (panel?.scrollHeight ?? 0);
        by = Math.max(0, Math.min(start + height - (window.innerHeight - 112), start - 96));
      }
      const top = el.getBoundingClientRect().top;
      // A scroll down that didn't move it: the sticky column holds it, so it's only kept from being pushed away.
      if (asked > 0 && top > last - asked / 2) pinned = true;
      const p = reduce ? 1 : Math.min(1, (now - t0) / 450);
      const want = start - (pinned ? 0 : by) * (1 - (1 - p) ** 3);
      let off = top - want;
      if (pinned && off > 0) off = 0;
      asked = off >= 1 ? off : 0;
      last = top;
      if (Math.abs(off) >= 1) window.scrollBy({ top: off, behavior: "instant" });
      if (now - t0 < 700) raf = requestAnimationFrame(step);
    };
    // From the second frame: in the first, the part's new height is read before it's set back to grow from the old one.
    raf = requestAnimationFrame(() => (raf = requestAnimationFrame(step)));
    // The reader's own scrolling or typing takes over.
    const stop = () => cancelAnimationFrame(raf);
    const events = ["wheel", "touchstart", "keydown"] as const;
    for (const type of events) window.addEventListener(type, stop, { passive: true });
    return () => {
      clearTimeout(focus);
      stop();
      for (const type of events) window.removeEventListener(type, stop);
    };
  }, [editing]);

  // At rest a filled part is just the page; the outline comes with hover or focus, and holds while it's open.
  const idle = Boolean(content) && !editing;
  // Drawn as a line of its own around the part (12px out, 24px on wider screens) with the cards' own corner: an outline
  // that far out would round its corners to 44px.
  const outline = editing
    ? "before:border-2 before:border-iris"
    : idle
      ? "cursor-pointer before:border-[1.5px] before:border-transparent hover:before:border-iris/30 has-[:focus-visible]:before:border-iris/40"
      : "before:border-0";
  const emptyBox = emptyLook ? (
    // The part as it will stand, empty: a click anywhere on it adds it, like its Add.
    <div
      onClick={(e) => {
        if (!(e.target as Element).closest("button")) startEdit();
      }}
      className={`relative isolate cursor-pointer before:pointer-events-none before:absolute before:-inset-[13.5px] before:-z-10 before:rounded-[16px] before:border-[1.5px] before:border-dashed before:border-iris/25 before:transition before:content-[''] hover:before:border-iris/60 has-[:focus-visible]:before:border-solid has-[:focus-visible]:before:border-iris ${inCard ? "" : "sm:before:-inset-[25.5px] sm:before:rounded-[20px]"}`}
    >
      {emptyLook({ id: `edit-${part}`, onClick: startEdit, "aria-expanded": editing, label: TITLES[part].toLowerCase() })}
    </div>
  ) : (
    <button
      type="button"
      id={`edit-${part}`}
      onClick={startEdit}
      disabled={editing}
      aria-expanded={editing}
      // The dashed box is drawn where the part's outline will be (12px out, 24px on wider screens), so the
      // title is already where the part's own heading goes: filling the part moves nothing.
      className={`group relative isolate flex w-full items-center gap-5 text-left outline-none before:absolute before:-inset-[13.5px] before:-z-10 before:rounded-[16px] before:border-[1.5px] before:border-dashed before:border-iris/25 before:transition before:content-[''] hover:before:border-iris/60 hover:before:bg-lilac-soft/30 focus-visible:before:border-solid focus-visible:before:border-iris ${inCard ? "" : "sm:before:-inset-[25.5px] sm:before:rounded-[20px]"}`}
    >
      <span className="min-w-0 flex-1">
        <span
          className="block text-2xl font-semibold leading-tight tracking-tight text-ink/75 sm:text-[28px]"
        >
          {title.text}
        </span>
        <span className="mt-1.5 block text-sm leading-5 text-muted">{HINTS[part]}</span>
      </span>
      <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-iris/30 bg-white px-3.5 text-[13px] font-semibold text-iris transition group-hover:border-iris">
        <SolidGlyph name="plus" className="size-3" />
        Add
      </span>
    </button>
  );
  // The fields exist while the part is open, and while it's closed with changes still to save.
  const live = editing || mounted;
  return (
    <div
      id={part}
      ref={frame}
      // A click anywhere on the part opens it, except on what's clickable in it (a link, a button).
      onClick={(e) => {
        if (idle && !(e.target as Element).closest("a, button, input, textarea, select, label")) startEdit();
      }}
      className={`group/part relative scroll-mt-28 scroll-mb-32 before:pointer-events-none before:absolute before:-inset-[12px] before:rounded-[16px] before:transition-colors before:duration-300 before:content-[''] ${inCard ? "" : "sm:before:-inset-[24px] sm:before:rounded-[20px]"} ${outline}`}
    >
      <Smooth>
        {inline ? (
          <>
            {/* Written in place: the fields stand where the part shows; closed, the part shows again. The part stays put in
                the page's tree, so closing never rebuilds it (or loses the focus on its button) when the fields go. */}
            <div hidden={editing}>
              <div key={shown} className={swapped.current && !emptyLook ? "fade-in" : ""}>
                {content ?? emptyBox}
              </div>
            </div>
            <div hidden={!editing}>{live && children}</div>
          </>
        ) : (
          // A part that appears (or goes back to its empty box) fades in where it stands: its title is already in place.
          <div key={shown} className={swapped.current && !emptyLook ? "fade-in" : ""}>
            {content ??
              (editing ? (
                // Open but still empty: the part's heading where it will be, faint until something's typed under it.
                title.real ? (
                  <h2 className="text-2xl font-semibold leading-tight tracking-tight text-ink/35 sm:text-[28px]">{title.text}</h2>
                ) : null
              ) : (
                emptyBox
              ))}
          </div>
        )}
      </Smooth>
      {idle && (
        <button
          type="button"
          id={`edit-${part}`}
          onClick={startEdit}
          aria-label={`Edit ${TITLES[part].toLowerCase()}`}
          // On the outline's straight top line, clear of its rounded corner; inside the corner for the thank-you note.
          className={`absolute ${EDIT_CHIP} ${inCard ? "right-3 top-3" : "-top-[27px] right-5 sm:-top-[39px] sm:right-6"}`}
        >
          <SolidGlyph name="pencil" className="size-3" />
          Edit
        </button>
      )}
      {!inline && (
        <div className={`expand ${styles.panel}`} data-open={editing ? "" : undefined} inert={!editing}>
          <div>
            {live && (
              // Under the part as it will look (or its faint heading), after a hairline.
              <div className={content || title.real ? "mt-6 border-t border-iris/15 pt-6 sm:mt-8 sm:pt-8" : ""}>
                {children}
                {after && <div className="mt-6 border-t border-line pt-5">{after}</div>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A part's fields in a form of their own. Done (or Enter) checks them the way the save will and folds them away; what
 * was typed stays on the page and in the save bar until it's saved or discarded. Undo puts this part back as saved.
 */
function PartForm({
  part,
  register,
  changed,
  error,
  onError,
  onDone,
  onUndo,
  rises = false,
  children,
}: {
  part: FieldPart;
  register: (part: FieldPart, form: HTMLFormElement | null) => void;
  changed: boolean;
  error: string | null;
  onError: (message: string | null) => void;
  onDone: () => void;
  onUndo: () => void;
  /** Written in place (About, the thank-you note): Done rises in under the text each time the part opens. */
  rises?: boolean;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  // As the fields grow (a line added, a longer text), Done is kept above the save bar when it's near the screen's end.
  const keepDoneInView = () =>
    requestAnimationFrame(() => {
      const box = footer.current?.getBoundingClientRect();
      const limit = window.innerHeight - 112;
      if (box && box.bottom > limit && box.top < window.innerHeight) window.scrollBy({ top: box.bottom - limit });
    });
  // After the fields' own layout effects, so the form is read as it first shows.
  useLayoutEffect(() => {
    register(part, form.current);
    return () => register(part, null);
  }, [part, register]);
  return (
    <form
      ref={form}
      noValidate
      onInput={() => {
        if (error) onError(null);
        keepDoneInView();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const problem = problemIn(e.currentTarget);
        if (problem === null) onDone();
        else onError(problem || null);
      }}
      className="space-y-5"
    >
      <div>
        <div className="space-y-5">{children}</div>
        {error && (
          <Message role="alert" className="mt-2">
            {error}
          </Message>
        )}
      </div>
      <div ref={footer} className={`flex items-center justify-end gap-2 ${rises ? "rise-in" : ""}`}>
        {changed && (
          <button
            type="button"
            onClick={onUndo}
            className="inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold text-muted transition hover:bg-paper hover:text-ink"
          >
            Undo changes
          </button>
        )}
        <button type="submit" className="btn-dark h-11 min-w-[6.5rem] py-0">
          Done
        </button>
      </div>
    </form>
  );
}

/**
 * The display name, edited where it is: a click turns it into a field set in the same type. Enter or clicking away
 * keeps what was typed for the save bar, Escape puts back what was there.
 */
function NameEditor({ saved, current, content, onDraft }: { saved: string; current: string; content: ReactNode; onDraft: (draft: PageDraft) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(current);
  const before = useRef(current);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) return;
    const field = input.current;
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  }, [editing]);

  const begin = () => {
    before.current = current;
    setValue(current);
    setEditing(true);
  };
  const keep = (name: string) => onDraft({ name: keptName(name, saved) });
  const finish = () => {
    // An empty name can't be saved, so it goes back to what's saved.
    keep(value.trim() ? value : saved);
    setEditing(false);
  };
  const undo = () => {
    keep(before.current);
    setEditing(false);
  };

  if (!editing) {
    return (
      // Room under the name for its outline, so the outline never runs into the line below.
      <div id="name" className="scroll-mt-28 pb-3">
        {/* Not a <button>: the name is a heading, and a heading can't sit inside one. */}
        <div
          role="button"
          tabIndex={0}
          id="edit-name"
          onClick={begin}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              begin();
            }
          }}
          title="Click to change your name"
          className="group/part relative inline-block max-w-full cursor-pointer rounded-[2px] text-left outline outline-[1.5px] outline-offset-[10px] outline-transparent transition-[outline-color] duration-300 hover:outline-iris/30 focus-visible:outline-iris/40"
        >
          {content}
          <span className="sr-only">Change your display name</span>
          <span aria-hidden className={`absolute -top-[25px] right-3.5 ${EDIT_CHIP.replace("group-has-[:focus-visible]/part", "group-focus-visible/part")}`}>
            <SolidGlyph name="pencil" className="size-3" />
            Edit
          </span>
        </div>
      </div>
    );
  }
  return (
    <div id="name" className="scroll-mt-28">
      <h1 className="display inline-block max-w-full rounded-[2px] text-[clamp(2rem,3vw,3rem)] outline-2 outline-offset-[10px] outline outline-iris">
        {/* As wide as its text (size=1 drops the input's own default width), so the period stays right after it. */}
        <span className="inline-grid max-w-full align-baseline">
          <span aria-hidden className="invisible col-start-1 row-start-1 whitespace-pre">
            {value || " "}
          </span>
          <input
            ref={input}
            value={value}
            size={1}
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            aria-label="Display name"
            onChange={(e) => {
              setValue(e.target.value);
              keep(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                finish();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                undo();
              }
            }}
            onBlur={finish}
            className="col-start-1 row-start-1 w-full min-w-[1ch] bg-transparent p-0 outline-none"
          />
        </span>
        .
      </h1>
      <p className="mt-4 text-[13px] leading-5 text-muted">Enter to finish, Esc to undo.</p>
    </div>
  );
}

/** The photo with a camera on its corner: pick a photo, place and zoom it, and it shows on the page until it's saved. */
function AvatarEditor({
  content,
  saving,
  error,
  onPhoto,
}: {
  content: ReactNode;
  saving: boolean;
  error: string | null;
  onPhoto: (photo: Blob | null, problem?: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const pick = (picked: File | undefined) => {
    if (!picked) return;
    if (!/^image\/(png|jpeg|webp)$/.test(picked.type)) return onPhoto(null, "Use a PNG, JPEG or WebP photo.");
    if (picked.size > 20_000_000) return onPhoto(null, "That photo is too big. Try one under 20 MB.");
    setFile(picked);
  };

  return (
    <div id="avatar" className="relative shrink-0 scroll-mt-28">
      {content}
      <button
        type="button"
        id="edit-avatar"
        onClick={() => picker.current?.click()}
        disabled={saving}
        aria-label="Change your photo"
        title="Change your photo"
        className="absolute -bottom-2 -right-2 grid size-9 place-items-center rounded-full bg-iris text-white shadow-[0_8px_20px_-8px_rgba(91,108,242,0.8)] ring-4 ring-paper transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris disabled:opacity-60"
      >
        <SolidGlyph name="camera" className="size-4" />
      </button>
      <input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {file && (
        <PhotoCropper
          file={file}
          onCancel={() => {
            setFile(null);
            requestAnimationFrame(() => document.getElementById("edit-avatar")?.focus());
          }}
          onUse={(photo) => {
            setFile(null);
            onPhoto(photo);
            requestAnimationFrame(() => document.getElementById("edit-avatar")?.focus());
          }}
        />
      )}
      {error && (
        <Message role="alert" className="absolute left-0 top-full z-10 mt-2 w-64">
          {error}
        </Message>
      )}
    </div>
  );
}

/** The goal's two values reported together, since the page shows both. */
function GoalEditor({
  saved,
  startAt,
  onDraft,
  onRemove,
}: {
  saved: CreatorPageModel;
  startAt: number | null;
  onDraft: (draft: PageDraft) => void;
  onRemove: () => void;
}) {
  const goal = useRef<{ units: number | null; period: GoalPeriod }>({
    units: saved.goal?.units ?? null,
    period: saved.goal?.period ?? "one-time",
  });
  const change = (next: Partial<{ units: number | null; period: GoalPeriod }>) => {
    goal.current = { ...goal.current, ...next };
    onDraft({ goal: goal.current });
  };
  return (
    <GoalField
      defaultValue={saved.goal?.units ?? null}
      defaultPeriod={saved.goal?.period ?? "one-time"}
      startAt={startAt}
      onRemove={onRemove}
      onValueChange={(units) => change({ units })}
      onPeriodChange={(period) => change({ period })}
    />
  );
}

/** A part's fields, starting from what's saved; each change shows on the page at once. */
function PartFields({
  part,
  saved,
  page,
  goalStartAt,
  onRemoveGoal,
  repos,
  aiDrafts,
  onDraft,
}: {
  part: FieldPart;
  saved: CreatorPageModel;
  /** The page as it shows now (unsaved name and photo included). */
  page: CreatorPageModel;
  goalStartAt: number | null;
  onRemoveGoal: () => void;
  repos: RepoSuggestion[];
  aiDrafts: boolean;
  onDraft: (draft: PageDraft) => void;
}) {
  switch (part) {
    case "project":
      return (
        <ProjectFields
          defaultUrl={saved.projectUrl ?? ""}
          defaultName={saved.projectName && hasProjectNameText(saved.projectName) ? saved.projectName : ""}
          repos={repos}
          onValueChange={(project) => onDraft({ project })}
        />
      );
    case "about":
      return (
        <DescriptionField
          defaultValue={saved.bio}
          onValueChange={(bio) => onDraft({ bio })}
          ai={aiDrafts ? { projectUrl: saved.projectUrl ?? "" } : undefined}
        />
      );
    case "token-use":
      return <TokenUseField defaultValue={saved.tokenUse} onValueChange={(tokenUse) => onDraft({ tokenUse })} />;
    case "thank-you":
      return (
        <ThankYouField
          defaultValue={saved.thankYou}
          onValueChange={(thankYou) => onDraft({ thankYou })}
          name={page.name}
          firstName={shortName(page.name) || page.name}
          avatarUrl={page.avatarUrl}
        />
      );
    case "goal":
      return <GoalEditor saved={saved} startAt={goalStartAt} onDraft={onDraft} onRemove={onRemoveGoal} />;
    case "links":
      return (
        <>
          <SocialFields defaultValue={saved.socials} onValueChange={(socials) => onDraft({ socials })} />
          <p className="text-xs text-muted">Shown under your name. Leave a field empty to remove it.</p>
        </>
      );
  }
}

/**
 * Rises from the bottom of the screen as soon as anything on the page differs from what's saved: Save, Preview (the
 * page exactly as visitors will see it) and Discard. What a save did, or why it couldn't, is the site's usual message.
 */
function SaveBar({
  shown,
  previewing,
  saving,
  note,
  done,
  onSave,
  onPreview,
  onDiscard,
}: {
  shown: boolean;
  previewing: boolean;
  saving: boolean;
  note: string | null;
  done: boolean;
  onSave: () => void;
  onPreview: (on: boolean) => void;
  onDiscard: () => void;
}) {
  const said = done || Boolean(note);
  return (
    <div
      inert={!shown}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(1rem,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-[450ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] sm:px-6 ${
        shown ? "translate-y-0 opacity-100" : "translate-y-[calc(100%+1.5rem)] opacity-0"
      }`}
    >
      <div
        role="region"
        aria-label="Unsaved changes"
        className="pointer-events-auto flex w-full max-w-[600px] flex-wrap items-center gap-x-3 gap-y-1 rounded-[22px] border border-line bg-white p-2 shadow-[0_24px_60px_-22px_rgba(28,28,30,0.45)] sm:flex-nowrap"
      >
        {/* On a phone the plain label gives way to the buttons; a result or a problem gets a line of its own. */}
        <div aria-live="polite" className={`min-w-0 flex-1 px-3 ${said ? "max-sm:basis-full max-sm:pt-2" : "max-sm:hidden"} ${done ? "py-3" : ""}`}>
          {done ? (
            <Message tone="success">Saved. Your page is updated.</Message>
          ) : note ? (
            <Message>{note}</Message>
          ) : (
            <p className="flex items-center gap-2.5 text-[13px] font-medium leading-5 text-ink">
              <span className="size-2 shrink-0 rounded-full bg-iris" />
              {previewing ? "Previewing your page" : "Unsaved changes"}
            </p>
          )}
        </div>
        {!done && (
          <div className="ml-auto flex items-center gap-1.5">
            {!previewing && (
              <button
                type="button"
                onClick={onDiscard}
                disabled={saving}
                className="inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold text-muted transition hover:bg-paper hover:text-ink disabled:opacity-40"
              >
                Discard
              </button>
            )}
            <button type="button" onClick={() => onPreview(!previewing)} disabled={saving} aria-pressed={previewing} className="btn-line h-11 px-4 py-0">
              {previewing ? (
                <>
                  <SolidGlyph name="pencil" className="size-3.5" />
                  Back to editing
                </>
              ) : (
                "Preview"
              )}
            </button>
            <button type="button" onClick={onSave} disabled={saving} className="btn-dark h-11 min-w-[5.5rem] px-5 py-0 disabled:cursor-wait disabled:opacity-100">
              {saving ? <Spinner className="size-4" /> : "Save"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The page editor: the creator's real page, drawn by the same component as /<username>, with every part editable
 * where it sits and paying switched off. What's typed shows on the page at once; nothing is saved until Save in the
 * bar that rises once something changed. /dashboard/settings#about (and the other parts) opens that part.
 */
export function PageEditor({
  saved,
  repos,
  aiDrafts,
  readme = null,
}: {
  saved: CreatorPageModel;
  repos: RepoSuggestion[];
  aiDrafts: boolean;
  /** The saved GitHub project, its badge and how the last "Add to README" went, for the quick add under the project. */
  readme?: { repo: string; badgeSrc: string; notice: ReadmeBadgeNotice | null } | null;
}) {
  const [open, setOpen] = useState<FieldPart[]>([]);
  const [draft, setDraft] = useState<PageDraft>({});
  // A photo placed in the cropper: the browser's copy shows until the saved one is on the page; `stored` once uploaded.
  const [photo, setPhoto] = useState<{ blob: Blob; url: string; stored?: string } | null>(null);
  const [typed, setTyped] = useState<{ repo: string; stats: RepoStats | null } | null>(null);
  // Parts whose form differs from how it opened, read from the forms themselves.
  const [changedForms, setChangedForms] = useState<FieldPart[]>([]);
  const [errors, setErrors] = useState<Partial<Record<FieldPart, string>>>({});
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Shared with the Page tab, which hides its settings while the page is previewed.
  const [previewing, setPreviewing] = usePreviewing();
  const [done, setDone] = useState(false);
  const [saving, startSaving] = useTransition();
  // A save that went through, until the page from the server shows it.
  const [landing, setLanding] = useState<SavedChanges | null>(null);
  // What a save took from the page when Save was pressed, from then until the page shows it: each changed part's form,
  // the name and the photo. What is typed or picked after is measured against this, not against what was saved.
  const [sending, setSending] = useState<{ sent: Partial<Record<FieldPart, string>>; name: string; photo: Blob | null } | null>(null);
  const busy = saving || landing !== null;
  // Bumped to start every form again from what's saved (after Save or Discard); per part for Undo.
  const [generation, setGeneration] = useState(0);
  const [resets, setResets] = useState<Partial<Record<FieldPart, number>>>({});
  const [inputs, setInputs] = useState(0);

  const forms = useRef(new Map<FieldPart, { form: HTMLFormElement; first: string }>());
  const register = useCallback((part: FieldPart, form: HTMLFormElement | null) => {
    if (form) forms.current.set(part, { form, first: formValues(form) });
    else forms.current.delete(part);
    setInputs((n) => n + 1);
  }, []);

  // Which forms differ from how they opened, after every change (fields report each one as a draft).
  useEffect(() => {
    const changed = [...forms.current].filter(([, f]) => formValues(f.form) !== f.first).map(([part]) => part);
    setChangedForms((current) => (current.length === changed.length && current.every((p) => changed.includes(p)) ? current : changed));
  }, [draft, inputs]);

  useEffect(() => {
    const fromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!isPart(id)) return;
      setPreviewing(false);
      if (id !== "avatar" && id !== "name") setOpen((current) => (current.includes(id) ? current : [...current, id]));
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "center" }));
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  // GitHub's numbers for a newly typed project, a moment after typing stops.
  const link = draft.project ? normalizeProjectUrl(draft.project.url) : null;
  const typedRepo = link && "url" in link && link.url ? githubRepo(link.url) : null;
  const savedRepo = githubRepo(saved.projectUrl);
  useEffect(() => {
    if (!typedRepo || typedRepo.toLowerCase() === savedRepo?.toLowerCase()) return;
    let live = true;
    const timer = setTimeout(() => {
      previewRepoStatsAction(`https://github.com/${typedRepo}`)
        .then((stats) => live && setTyped({ repo: typedRepo, stats }))
        .catch(() => undefined);
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [typedRepo, savedRepo]);

  const nameChanged = draft.name !== undefined && draft.name.trim() !== "" && draft.name.trim() !== saved.name;
  const changed = changedForms.length > 0 || nameChanged || photo !== null;
  const page = draftPage(saved, { ...draft, avatarUrl: photo?.url }, typed && typed.repo === typedRepo ? typed.stats : null);
  const firstName = shortName(page.name) || page.name;

  // Leaving with unsaved changes asks first: closing or reloading the tab, links to other pages of the site, and
  // the browser's Back and Forward.
  useEffect(() => {
    if (!changed) return;
    const leave = () => window.confirm("Leave without saving? Your changes to your page will be lost.");
    const unguard = guardHistory(leave);
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const to = new URL(anchor.href, window.location.href);
      if (to.origin !== window.location.origin || (to.pathname === window.location.pathname && to.search === window.location.search)) return;
      if (!leave()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      unguard();
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [changed]);

  // The bar's "Saved" stays a moment, then the bar goes down.
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [done]);

  // The bar never covers the end of the page.
  const barShown = changed || done;
  useEffect(() => {
    if (!barShown) return;
    document.body.style.paddingBottom = "6.5rem";
    return () => {
      document.body.style.paddingBottom = "";
    };
  }, [barShown]);

  // The browser's copy of a picked photo is let go once it's replaced, saved or discarded.
  const photoUrl = photo?.url;
  useEffect(() => {
    if (!photoUrl) return;
    return () => URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  const update = (next: PageDraft) => {
    setNote(null);
    setDraft((current) => {
      const merged = { ...current, ...next };
      for (const key of Object.keys(next) as (keyof PageDraft)[]) if (next[key] === undefined) delete merged[key];
      return merged;
    });
  };
  const openPart = (part: FieldPart) => {
    setPreviewing(false);
    if (part === "goal" && !open.includes("goal")) {
      if (!saved.goal && !changedForms.includes("goal")) {
        // A new goal shows at its starting amount from the moment it opens, so the part grows once, smoothly; its
        // fields start over and pick that amount, which makes it a change to save.
        setResets((current) => ({ ...current, goal: (current.goal ?? 0) + 1 }));
        update({ goal: { units: GOAL_START_UNITS, period: "one-time" } });
      } else if (saved.goal && draft.goal?.units === null) {
        // A removed goal opened again comes back as saved.
        undoPart("goal");
      }
    }
    setOpen((current) => (current.includes(part) ? current : [...current, part]));
  };
  const closePart = (part: FieldPart) => {
    setOpen((current) => current.filter((p) => p !== part));
    requestAnimationFrame(() => document.getElementById(`edit-${part}`)?.focus({ preventScroll: true }));
  };
  const setError = (part: FieldPart, message: string | null) =>
    setErrors((current) => {
      const next = { ...current };
      if (message) next[part] = message;
      else delete next[part];
      return next;
    });
  const undoPart = (part: FieldPart) => {
    setResets((current) => ({ ...current, [part]: (current[part] ?? 0) + 1 }));
    setError(part, null);
    update({ [KEY[part]]: undefined });
    // A goal that wasn't there before has nothing to go back to but its empty part.
    if (part === "goal" && !saved.goal) closePart("goal");
  };
  // "Remove goal": a saved goal goes (to save), a new one is dropped; either way the part shows as it does without one.
  const removeGoal = () => (saved.goal ? closePart("goal") : undoPart("goal"));
  const startOver = () => {
    setDraft({});
    setPhoto(null);
    setOpen([]);
    setErrors({});
    setPhotoError(null);
    setNote(null);
    setPreviewing(false);
    setGeneration((n) => n + 1);
  };

  // The unsaved values stay on the page until the saved page arrives showing them, then the editor starts over from
  // it, so nothing flashes back to how it was. If the page is slow to come, the editor starts over anyway.
  useEffect(() => {
    if (!landing || !sending) return;
    const settle = () => {
      const revisions = [...forms.current].map(([part, f]) => ({ part, key: KEY[part], first: f.first, now: formValues(f.form), sent: sending.sent[part] }));
      const result = settleSave(draft, revisions, { sent: sending.name, typed: draft.name }, { sent: sending.photo, now: photo?.blob ?? null });
      setLanding(null);
      setSending(null);
      if (!result.unsaved) {
        startOver();
        setDone(true);
        return;
      }
      // Something was typed while saving: only what was sent is put away; the rest stays, unsaved.
      setDraft(result.draft);
      if (!result.keepPhoto) setPhoto(null);
      setOpen((current) => current.filter((part) => !result.cleared.includes(part)));
      setResets((current) => ({ ...current, ...Object.fromEntries(result.cleared.map((part) => [part, (current[part] ?? 0) + 1])) }));
      for (const part of result.rebased) forms.current.get(part)!.first = sending.sent[part]!;
      setInputs((n) => n + 1);
    };
    if (pageShowsSave(saved, landing)) {
      settle();
      return;
    }
    const timer = setTimeout(settle, 5000);
    return () => clearTimeout(timer);
    // `draft` and `photo` too, so a late settle merges with what was typed or picked while waiting, not with older ones.
  }, [saved, landing, sending, draft, photo]);

  const save = () => {
    if (busy) return;
    // Every changed part is checked the way Done checks it; the first that can't be saved opens with its problem.
    const problems = changedForms.flatMap((part) => {
      const entry = forms.current.get(part);
      if (!entry) return [];
      const problem = problemIn(entry.form);
      return problem === null ? [] : [{ part, problem }];
    });
    if (problems.length) {
      setPreviewing(false);
      for (const { part, problem } of problems) {
        openPart(part);
        setError(part, problem || null);
      }
      setNote(problems.length === 1 ? `Check ${TITLES[problems[0].part].toLowerCase()} first.` : "Check the open parts first.");
      return;
    }
    const profile = new FormData();
    const sent: Partial<Record<FieldPart, string>> = {};
    for (const part of changedForms) {
      sent[part] = formValues(forms.current.get(part)!.form);
      for (const [name, value] of new FormData(forms.current.get(part)!.form)) profile.append(name, value);
    }
    if (nameChanged) profile.set("displayName", draft.name!.trim());
    const parsed = parseProfileForm(profile);
    const update = "update" in parsed ? parsed.update : {};
    setSending({ sent, name: nameChanged ? draft.name!.trim() : saved.name, photo: photo?.blob ?? null });

    startSaving(async () => {
      setNote(null);
      try {
        let stored = photo?.stored ?? null;
        if (photo && !stored) {
          const upload = new FormData();
          upload.set("avatar", new File([photo.blob], photo.blob.type === "image/webp" ? "avatar.webp" : "avatar.jpg", { type: photo.blob.type }));
          const answer = await uploadAvatarAction(upload);
          if ("error" in answer) {
            setPhotoError(answer.error);
            setNote("Your photo couldn't be saved.");
            setSending(null);
            return;
          }
          // Kept as uploaded, so trying again after a problem below doesn't upload it twice. Loaded before the page
          // switches to it, so the photo never blinks to empty on the way.
          stored = answer.url;
          await preloadImage(answer.url);
          const url = answer.url;
          setPhoto((current) => current && { ...current, stored: url });
        }
        if ([...profile.keys()].length) {
          const answer = await updateProfileAction({}, profile);
          if (answer.error) {
            setNote(answer.error);
            setSending(null);
            return;
          }
        }
        setLanding({ update, avatarUrl: stored });
      } catch {
        setNote("We couldn't save just now. Try again.");
        setSending(null);
      }
    });
  };

  const body = (
    <CreatorPageBody
      page={page}
      preview
      // Like the real page, the goal and support card stay in view while scrolling, except while the goal's fields
      // are open, which could be taller than the screen.
      pinned={!open.includes("goal")}
      edit={(part, content) => {
        if (part === "avatar")
          return (
            <AvatarEditor
              content={content}
              saving={busy && photo !== null}
              error={photoError}
              onPhoto={(blob, problem) => {
                setPhotoError(problem ?? null);
                setNote(null);
                if (blob) setPhoto({ blob, url: URL.createObjectURL(blob) });
              }}
            />
          );
        if (part === "name") return <NameEditor saved={nameBase(saved.name, sending !== null)} current={page.name} content={content} onDraft={update} />;
        const title =
          part === "about" || part === "token-use"
            ? { text: TITLES[part], real: true }
            : part === "links"
              ? { text: `Find ${firstName} on`, real: true }
              : { text: TITLES[part], real: false };
        const isChanged = changedForms.includes(part);
        return (
          <EditFrame
            part={part}
            title={title}
            content={content}
            editing={open.includes(part)}
            keep={isChanged}
            onEdit={() => openPart(part)}
            after={part === "project" && readme ? <ReadmeQuickAdd {...readme} unsaved={changed} /> : null}
            inCard={part === "thank-you"}
            inline={part === "about" || part === "thank-you"}
            emptyLook={
              part === "thank-you"
                ? (add) => (
                    <>
                      <RestingThankYou name={page.name} firstName={firstName} avatarUrl={page.avatarUrl} />
                      <AddUnder {...add} />
                    </>
                  )
                : part === "goal"
                  ? (add) => <RestingGoal action={<AddOnCard {...add} />} />
                  : null
            }
          >
            <PartForm
              key={`${generation}-${resets[part] ?? 0}`}
              part={part}
              register={register}
              changed={isChanged}
              error={errors[part] ?? null}
              onError={(message) => setError(part, message)}
              onDone={() => {
                setError(part, null);
                closePart(part);
              }}
              onUndo={() => undoPart(part)}
              rises={part === "about" || part === "thank-you"}
            >
              <PartFields
                part={part}
                saved={saved}
                page={page}
                goalStartAt={!saved.goal && open.includes("goal") ? GOAL_START_UNITS : null}
                onRemoveGoal={removeGoal}
                repos={repos}
                aiDrafts={aiDrafts}
                onDraft={update}
              />
            </PartForm>
          </EditFrame>
        );
      }}
    />
  );

  return (
    <>
      {/* The editor stays in the page while previewing (hidden), so nothing typed is lost by looking. */}
      <div hidden={previewing}>{body}</div>
      {previewing && (
        <div className="rise-in">
          <CreatorPageBody page={page} preview />
        </div>
      )}
      <SaveBar
        shown={barShown}
        previewing={previewing}
        saving={busy}
        note={note}
        done={done}
        onSave={save}
        onPreview={(on) => {
          setPreviewing(on);
          document.getElementById("page-editor")?.scrollIntoView({ block: "start" });
        }}
        onDiscard={startOver}
      />
    </>
  );
}
