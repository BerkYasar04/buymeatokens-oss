"use client";

// Page detail inputs shared by the guided setup and the settings page. Each field keeps its own state
// (so React's form reset after a failed action never wipes what was typed) and reports changes through
// `onValueChange` for callers that need the value as it changes.

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { draftWithAiAction, type DraftResult } from "@/app/draft-actions";
import { Avatar } from "@/components/avatar";
import { Glyph, SolidGlyph, Spinner, type GlyphName } from "@/components/glyph";
import { MESSAGE_ACTION, Message } from "@/components/form-message";
import { CheckDot } from "@/components/icons";
import { SocialIcon } from "@/components/social-icons";
import type { DraftField } from "@/lib/ai-draft";
import { formatTokens, formatUsd } from "@/lib/format";
import { supportCents } from "@/lib/pricing";
import type { RepoSuggestion } from "@/lib/github";
import { PROJECT_REPOS_ERROR, type RepoSearchResult } from "@/lib/repo-search";
import {
  BIO_MAX_LENGTH,
  GOAL_MAX_UNITS,
  GOAL_PERIODS,
  type GoalPeriod,
  PROJECT_NAME_MAX_LENGTH,
  THANK_YOU_MAX_LENGTH,
  TOKEN_USE_ITEM_MAX_LENGTH,
  TOKEN_USE_MAX_ITEMS,
  normalizeProjectUrl,
  parseGoalUnits,
  projectNameFromUrl,
  tokenUseItems,
  tokenUseLineProblem,
} from "@/lib/profile";
import { SOCIAL_NETWORKS, normalizeSocial, socialInputValue, type SocialKey, type Socials } from "@/lib/socials";

/** One of a row of equal options (prices, goals): lilac-soft with an iris edge when picked. */
const tile = (active: boolean) =>
  `grid h-12 min-w-0 place-items-center rounded-xl border text-[15px] font-semibold tabular-nums transition duration-200 ${
    active
      ? "border-iris bg-lilac-soft text-ink ring-4 ring-iris/10"
      : "border-line bg-white text-ink/65 hover:border-ink/30 hover:text-ink"
  }`;

/** A text input with something fixed in front of it (an icon, a "$", a domain). */
const group = (invalid = false) =>
  `flex items-center rounded-xl border bg-white transition focus-within:ring-4 ${
    invalid ? "border-red-300 focus-within:border-red-500 focus-within:ring-red-100" : "border-line focus-within:border-iris focus-within:ring-iris/15"
  }`;

function Counter({ id, length, max }: { id: string; length: number; max: number }) {
  return (
    <p id={id} className={`shrink-0 tabular-nums ${length >= max ? "font-semibold text-iris" : ""}`}>
      {length.toLocaleString("en-US")} / {max.toLocaleString("en-US")}
    </p>
  );
}

/**
 * The last tile in a row of options: type your own number. Shows "Other" until something is typed, then the
 * number with its unit, centered like the preset tiles beside it.
 */
function CustomTile({
  active,
  value,
  onChange,
  maxLength,
  before,
  after,
  label,
}: {
  active: boolean;
  value: string;
  onChange: (digits: string) => void;
  maxLength: number;
  before?: string;
  after?: string;
  label: string;
}) {
  return (
    <label className={`${tile(active)} cursor-text`}>
      <span className="flex items-baseline justify-center">
        {value && before}
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={maxLength}
          autoComplete="off"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
          placeholder="Other"
          style={{ width: value ? `${value.length + 0.15}ch` : "5ch" }}
          className="min-w-0 bg-transparent text-center text-[15px] font-semibold text-ink outline-none placeholder:font-medium placeholder:text-ink/65"
        />
        {value && after}
      </span>
    </label>
  );
}

/** Where "Write with AI" reads from. Leave it out to hide the button (AI drafts off). `projectUrl` can be empty or not GitHub: the server then writes from the saved project details. */
export type AiDraftSource = { projectUrl: string };

type DraftStatus = "idle" | "reading" | "writing";

/**
 * "Write with AI" for one text field: asks the server for a draft, then types it into the field. Remembers what
 * the field held before, so the creator can put it back until they start editing the draft.
 */
function useAiDraft(field: DraftField, source: AiDraftSource | undefined, current: string, apply: (text: string) => void) {
  const [status, setStatus] = useState<DraftStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [drafted, setDrafted] = useState<{ repo: string; previous: string | null } | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const run = async () => {
    if (!source || status !== "idle") return;
    setError(null);
    setStatus("reading");
    let result: DraftResult;
    try {
      result = await draftWithAiAction(field, source.projectUrl);
    } catch {
      result = { error: "Something went wrong. Check your connection and try again." };
    }
    if ("error" in result) {
      setError(result.error);
      setStatus("idle");
      return;
    }
    const { text } = result;
    setDrafted({ repo: result.repo, previous: current });
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      apply(text);
      setStatus("idle");
      return;
    }
    // Types the draft in, quick at first and settling at the end.
    setStatus("writing");
    const start = performance.now();
    const duration = Math.min(1400, 350 + text.length * 2);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      apply(text.slice(0, Math.round(text.length * (1 - (1 - t) ** 2))));
      if (t < 1) frame.current = requestAnimationFrame(step);
      else setStatus("idle");
    };
    frame.current = requestAnimationFrame(step);
  };

  return {
    status,
    busy: status !== "idle",
    error,
    drafted,
    run,
    undo: () => {
      if (drafted?.previous == null) return;
      apply(drafted.previous);
      setDrafted(null);
    },
    /** The creator typed: the draft is theirs now, so there is nothing to undo to. */
    edited: () => {
      setError(null);
      setDrafted((d) => (d && d.previous !== null ? { ...d, previous: null } : d));
    },
  };
}

type AiDraft = ReturnType<typeof useAiDraft>;

function AiDraftButton({ ai, onStart }: { ai: AiDraft; onStart?: () => void }) {
  return (
    <button
      type="button"
      disabled={ai.busy}
      onClick={() => {
        onStart?.();
        void ai.run();
      }}
      title="Drafts this from your repo's README, or from your project details"
      className="group inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-lilac-soft px-2.5 text-xs font-semibold text-iris transition duration-200 hover:bg-lilac/70 hover:text-ink disabled:cursor-default disabled:hover:bg-lilac-soft disabled:hover:text-iris"
    >
      {ai.status === "reading" ? (
        <Spinner className="size-3.5" />
      ) : (
        <Glyph
          name="sparkles"
          strokeWidth={2}
          className={`size-3.5 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110 ${ai.status === "writing" ? "animate-pulse" : ""}`}
        />
      )}
      <span aria-live="polite">{ai.status === "reading" ? "Reading your project…" : ai.status === "writing" ? "Writing…" : "Write with AI"}</span>
    </button>
  );
}

/** The line under a field after a draft: where it came from, and a way back. Or why there is no draft. */
function AiDraftNote({ ai }: { ai: AiDraft }) {
  if (ai.error) {
    return (
      <Message role="alert">{ai.error}</Message>
    );
  }
  if (!ai.drafted) return null;
  return (
    <>
      Drafted by AI from {ai.drafted.repo}. Check it before you save.
      {ai.drafted.previous !== null && !ai.busy && (
        <>
          {" "}
          <button
            type="button"
            onClick={ai.undo}
            className="font-semibold text-ink underline decoration-ink/25 underline-offset-2 hover:decoration-ink"
          >
            Undo
          </button>
        </>
      )}
    </>
  );
}

export type ProjectValue = { url: string; name: string };

export function ProjectFields({
  defaultUrl,
  defaultName,
  repos,
  onValueChange,
  searchEnabled = false,
  reposError = null,
  error = null,
}: {
  defaultUrl: string;
  defaultName: string;
  repos: RepoSuggestion[];
  onValueChange?: (value: ProjectValue) => void;
  searchEnabled?: boolean;
  reposError?: string | null;
  /** The server's answer about the project, shown under the row like a wrong link. */
  error?: string | null;
}) {
  const [url, setUrl] = useState(defaultUrl);
  const [name, setName] = useState(defaultName);
  // Until the creator types a name, the name follows the link (repo name or site host).
  const [nameTouched, setNameTouched] = useState(Boolean(defaultName));
  const [search, setSearch] = useState("");
  // The link is checked once the creator leaves the field, so half-typed links don't flash an error.
  const [linkTouched, setLinkTouched] = useState(false);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<RepoSearchResult>({ repos, error: reposError ?? undefined });
  const [loading, setLoading] = useState(false);
  const query = search.trim();

  useEffect(() => {
    if (!searchEnabled) return;
    if (!query && !retry) {
      setResult({ repos, error: reposError ?? undefined });
      setLoading(false);
      return;
    }
    let live = true;
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/github/repos?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        const next = await response.json() as RepoSearchResult;
        if (live) setResult(response.ok && Array.isArray(next.repos) ? next : { repos: [], error: next.error || PROJECT_REPOS_ERROR });
      } catch {
        if (live) setResult({ repos: [], error: PROJECT_REPOS_ERROR });
      } finally {
        if (live) setLoading(false);
      }
    }, 300);
    return () => {
      live = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, retry, repos, reposError, searchEnabled]);

  const autoName = (value: string) => {
    const normalized = normalizeProjectUrl(value);
    return "url" in normalized && normalized.url ? projectNameFromUrl(normalized.url) : "";
  };
  const update = (next: ProjectValue) => {
    setUrl(next.url);
    setName(next.name);
    onValueChange?.(next);
  };
  const picked = (() => {
    const normalized = normalizeProjectUrl(url);
    return "url" in normalized ? normalized.url : null;
  })();
  const shown = [...(searchEnabled ? result.repos : repos)].sort((a, b) => b.stars - a.stars).slice(0, 3);
  const suggestion = (searchEnabled ? result.repos : repos).find((repo) => repo.url.toLowerCase() === picked?.toLowerCase())?.name || autoName(url);
  const linkCheck = url.trim() ? normalizeProjectUrl(url) : null;
  const linkProblem = linkCheck && "error" in linkCheck ? linkCheck.error : null;
  const linkError = linkTouched ? linkProblem : null;
  const rowError = linkError ?? error;
  // A wrong link holds back the form's save, Enter included (Skip still skips), so the only message is the one below
  // the field. An empty or fixed link clears it.
  const linkRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    linkRef.current?.setCustomValidity(linkProblem ?? "");
  }, [linkProblem]);
  // Offered only when it would change something.
  const offer = searchEnabled && suggestion && suggestion !== name.trim() ? suggestion.slice(0, PROJECT_NAME_MAX_LENGTH) : null;

  return (
    <div className="space-y-5">
      {searchEnabled && <div>
        <label htmlFor="repo-search" className="label">Search your repos</label>
        <input id="repo-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} maxLength={80} autoComplete="off" placeholder="Search by repository name" className="field" aria-describedby="repo-search-status" />
        <div id="repo-search-status" aria-live="polite" className={result.error || loading || !shown.length ? "mt-2" : "sr-only"}>
          {result.error && !loading ? (
            <Message>
              {result.error}
              {/* Only a failed load can be retried; "sign in again" or a too-long search can't. */}
              {result.error === PROJECT_REPOS_ERROR && (
                <>
                  {" "}
                  <button type="button" onClick={() => setRetry((value) => value + 1)} className={MESSAGE_ACTION}>
                    Try again
                  </button>{" "}
                  or paste a link.
                </>
              )}
            </Message>
          ) : loading || !shown.length ? (
            <p className="text-sm text-muted">{loading ? "Searching your repos…" : "No repos found. Try another search or paste a link."}</p>
          ) : null}
        </div>
      </div>}
      {!loading && shown.length > 0 && (
        <div>
          <p id="repos-label" className="label">
            Pick one of your repos
          </p>
          <div role="radiogroup" aria-labelledby="repos-label" className="space-y-2">
            {shown.map((r) => {
              const active = picked?.toLowerCase() === r.url.toLowerCase();
              return (
                <label
                  key={r.url}
                  className={`relative flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-iris ${
                    active ? "border-iris bg-lilac-soft ring-4 ring-iris/10" : "border-line bg-white hover:border-ink/30"
                  }`}
                >
                  {/* Native radios: one Tab stop, arrows move and pick. `form` points at no form, so the group is
                      never submitted (the link field below is what gets saved) and stays out of the settings form's
                      changed-values check. */}
                  <input
                    type="radio"
                    name="repo-pick"
                    form="repo-pick-unsubmitted"
                    value={r.url}
                    checked={active}
                    onChange={() => update({ url: r.url, name: searchEnabled ? name : nameTouched && name ? name : r.name })}
                    className="sr-only"
                  />
                  <SocialIcon network="github" className="size-4 shrink-0 text-ink" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{r.name}</span>
                    <span className="block truncate text-xs text-muted">{r.description || r.url.replace("https://", "")}</span>
                  </span>
                  {(searchEnabled || r.stars > 0) && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium tabular-nums text-muted">
                      <SolidGlyph name="star" className="size-3.5" />
                      {r.stars.toLocaleString("en-US")}
                    </span>
                  )}
                  <CheckDot on={active} className="size-[18px]" />
                </label>
              );
            })}
          </div>
        </div>
      )}
      {/* The row's message goes under the link on phones and under both fields from sm up, never in the link's
          narrow column. */}
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] sm:gap-x-3">
        <div className="order-1">
          <label htmlFor="projectUrl" className="label">
            {shown.length > 0 ? "Or paste a GitHub link" : "GitHub repository"}
          </label>
          <div className={group(Boolean(linkError))}>
            <SolidGlyph name="link" className="ml-3.5 size-4 shrink-0 text-muted" />
            <input
              id="projectUrl"
              name="projectUrl"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              maxLength={300}
              value={url}
              onChange={(e) => update({ url: e.target.value, name: searchEnabled || nameTouched ? name : autoName(e.target.value) })}
              ref={linkRef}
              onBlur={() => setLinkTouched(true)}
              onInvalid={(event) => {
                // Our message under the field instead of the browser's bubble, and the cursor back in the link.
                event.preventDefault();
                setLinkTouched(true);
                event.currentTarget.focus();
              }}
              placeholder="github.com/you/project"
              aria-invalid={linkError ? true : undefined}
              aria-describedby={rowError ? "projectUrl-error" : undefined}
              className="w-full min-w-0 bg-transparent px-2.5 py-2.5 text-sm text-ink outline-none placeholder:text-zinc-400"
            />
          </div>
        </div>
        <div className="order-3 mt-5 sm:order-2 sm:mt-0">
          <div className="mb-1.5 flex min-w-0 items-center justify-between gap-2">
            <label htmlFor="projectName" className="shrink-0 text-sm font-medium text-ink">
              Project name
            </label>
            {offer && (
              <button
                type="button"
                title={`Use ${offer}`}
                onClick={() => {
                  setNameTouched(true);
                  update({ url, name: offer });
                }}
                className="-my-0.5 inline-flex h-6 min-w-0 items-center rounded-full border border-line bg-paper px-2 text-[13px] font-medium text-ink transition hover:border-iris hover:bg-lilac-soft"
              >
                <span className="truncate">{offer}</span>
              </button>
            )}
          </div>
          <input
            id="projectName"
            name="projectName"
            maxLength={PROJECT_NAME_MAX_LENGTH}
            value={name}
            onChange={(e) => {
              setNameTouched(true);
              update({ url, name: e.target.value });
            }}
            placeholder={searchEnabled ? "Your project name" : "tiny-llm"}
            className="field"
          />
        </div>
        {rowError && (
          <Message id="projectUrl-error" role={linkError ? undefined : "alert"} className="order-2 mt-2 sm:order-3 sm:col-span-2">
            {rowError}
          </Message>
        )}
      </div>
    </div>
  );
}

/** A textarea as tall as its text, so it reads like the page's own paragraph while it's typed in. */
function useGrowingTextarea(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    // Hidden while its part is closed, it has no height; it fits again as soon as it shows.
    let last = el.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (el.offsetWidth !== last) {
        last = el.offsetWidth;
        fit();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [value]);
  return ref;
}

/**
 * The About text, written where it shows on the page: the part's heading with the formatting buttons on its right,
 * then the text itself in the page's own type, with what goes there shown faintly until something's typed.
 */
export function DescriptionField({
  defaultValue,
  onValueChange,
  heading = "About",
  placeholder = "What are you building?",
  ai: aiSource,
}: {
  defaultValue: string;
  onValueChange?: (bio: string) => void;
  /** The part's heading on the page. */
  heading?: string;
  placeholder?: string;
  ai?: AiDraftSource;
}) {
  const [description, setDescription] = useState(defaultValue);
  const textarea = useGrowingTextarea(description);

  const set = (value: string) => {
    setDescription(value);
    onValueChange?.(value);
  };
  const ai = useAiDraft("bio", aiSource, description, set);

  /** Wraps the selection (or a sample word) in Markdown, or prefixes the selected lines for lists. */
  const format = (tool: MarkdownTool) => {
    const el = textarea.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end, value } = el;
    let next: string;
    let from: number;
    let to: number;
    if (tool.line) {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const block = value.slice(lineStart, end) || tool.sample;
      const lines = block.split("\n").map((line, i) => `${tool.line === "numbered" ? `${i + 1}.` : "-"} ${line}`);
      const inserted = lines.join("\n");
      next = value.slice(0, lineStart) + inserted + value.slice(end);
      from = lineStart;
      to = lineStart + inserted.length;
    } else {
      const text = value.slice(start, end) || tool.sample;
      next = value.slice(0, start) + tool.before + text + tool.after + value.slice(end);
      from = start + tool.before.length;
      to = from + text.length;
    }
    if (next.length > BIO_MAX_LENGTH) return;
    set(next);
    ai.edited();
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(from, to);
    });
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-[28px]">{heading}</h2>
        <div className="flex items-center gap-1.5">
          <div role="toolbar" aria-label="Formatting" className="flex items-center">
            {MARKDOWN_TOOLS.map((tool, i) => (
              <span key={tool.name} className="flex items-center">
                {(i === 2 || i === 3) && <span aria-hidden className="mx-1 h-4 w-px bg-line" />}
                <button
                  type="button"
                  title={tool.shortcut ? `${tool.name} (Ctrl+${tool.shortcut.toUpperCase()})` : tool.name}
                  aria-label={tool.name}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => format(tool)}
                  className="grid size-8 place-items-center rounded-lg text-ink/55 transition hover:bg-white hover:text-ink hover:shadow-[0_1px_3px_rgba(28,28,30,0.12)]"
                >
                  <Glyph name={tool.icon} strokeWidth={2} className="size-4" />
                </button>
              </span>
            ))}
          </div>
          {aiSource && <AiDraftButton ai={ai} onStart={() => undefined} />}
        </div>
      </div>
      <label htmlFor="bio" className="sr-only">
        {placeholder}
      </label>
      {/* In the page's text size on phones too: the phone rule keeps a field at 16px or its surroundings' size. */}
      <div className="mt-4 text-lg">
        <textarea
          ref={textarea}
          id="bio"
          name="bio"
          rows={1}
          maxLength={BIO_MAX_LENGTH}
          value={description}
          readOnly={ai.busy}
          aria-busy={ai.busy || undefined}
          onChange={(event) => {
            set(event.target.value);
            ai.edited();
          }}
          onKeyDown={(event) => {
            if (!(event.ctrlKey || event.metaKey)) return;
            const tool = MARKDOWN_TOOLS.find((t) => t.shortcut === event.key.toLowerCase());
            if (tool) {
              event.preventDefault();
              format(tool);
            }
          }}
          aria-describedby="bio-help bio-count"
          placeholder={placeholder}
          className={`block min-h-[1.625em] w-full resize-none overflow-hidden bg-transparent p-0 text-lg leading-relaxed text-ink/85 outline-none placeholder:text-ink/35 ${
            ai.status === "reading" ? "ai-sheen" : ""
          }`}
        />
      </div>
      <div className="mt-4 flex items-start justify-between gap-4 text-xs text-muted">
        <div id="bio-help" className="min-w-0">
          {ai.error || ai.drafted ? <AiDraftNote ai={ai} /> : "Markdown works: select text and use the buttons, or Ctrl+B, I and K."}
        </div>
        <Counter id="bio-count" length={description.length} max={BIO_MAX_LENGTH} />
      </div>
    </div>
  );
}

type MarkdownTool = {
  name: string;
  icon: GlyphName;
  before: string;
  after: string;
  sample: string;
  shortcut?: string;
  line?: "bullet" | "numbered";
};

const MARKDOWN_TOOLS: MarkdownTool[] = [
  { name: "Bold", icon: "bold", before: "**", after: "**", sample: "bold text", shortcut: "b" },
  { name: "Italic", icon: "italic", before: "_", after: "_", sample: "italic text", shortcut: "i" },
  { name: "Link", icon: "link", before: "[", after: "](https://)", sample: "link text", shortcut: "k" },
  { name: "Bulleted list", icon: "list", before: "", after: "", sample: "List item", line: "bullet" },
  { name: "Numbered list", icon: "list-ordered", before: "", after: "", sample: "First item", line: "numbered" },
  { name: "Code", icon: "code", before: "`", after: "`", sample: "code" },
];

const TOKEN_IDEAS = [
  "Claude Code for refactors",
  "Cursor for new features",
  "Running evals and benchmarks",
  "Reviewing pull requests",
  "Writing docs and examples",
  "Answering issues faster",
];

const THANK_YOU_PLACEHOLDER = "Thank you for fueling this. Every token goes straight into the project.";
const THANK_YOU_TEXT =
  "mt-2 block min-h-[1.625em] w-full resize-none overflow-hidden bg-transparent p-0 text-sm leading-relaxed text-ink/85 outline-none placeholder:text-ink/35 [overflow-wrap:anywhere]";

/** The pinned note as supporters see it: the creator's photo and name on it, then its text. */
function ThankYouCard({ name, firstName, avatarUrl, children }: { name: string; firstName: string; avatarUrl: string | null; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-lilac/60 bg-lilac-soft/50 p-4 sm:p-5">
      <Avatar name={name} url={avatarUrl} className="size-10 shrink-0 rounded-xl! text-sm" />
      <div className="min-w-0 flex-1">
        <p className="flex items-start gap-2 text-sm font-semibold leading-5 text-ink">
          <SolidGlyph name="pin" className="mt-0.5 size-4 shrink-0 text-muted" />
          <span>Pinned note from {firstName}</span>
        </p>
        {children}
      </div>
    </div>
  );
}

/**
 * The thank-you note, written where it shows: in the pinned note with the creator's photo and name, in the note's own
 * type, with an example shown faintly until something's typed. Its count and Done rise in under it as it opens.
 */
export function ThankYouField({
  defaultValue,
  onValueChange,
  name,
  firstName,
  avatarUrl,
}: {
  defaultValue: string;
  onValueChange?: (text: string) => void;
  name: string;
  firstName: string;
  avatarUrl: string | null;
}) {
  const [text, setText] = useState(defaultValue);
  const textarea = useGrowingTextarea(text);
  return (
    <div>
      <ThankYouCard name={name} firstName={firstName} avatarUrl={avatarUrl}>
        <label htmlFor="thankYou" className="sr-only">
          Thank-you note
        </label>
        <textarea
          ref={textarea}
          id="thankYou"
          name="thankYou"
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onValueChange?.(e.target.value);
          }}
          aria-describedby="thankYou-count"
          placeholder={THANK_YOU_PLACEHOLDER}
          className={THANK_YOU_TEXT}
        />
      </ThankYouCard>
      <div className="rise-in mt-3 flex items-start justify-between gap-4 text-xs text-muted">
        <p>Plain text, pinned above your supporters.</p>
        {/* Counted the way the server counts (an emoji is one character), so the counter and the save agree. */}
        <Counter id="thankYou-count" length={Array.from(text).length} max={THANK_YOU_MAX_LENGTH} />
      </div>
    </div>
  );
}

/** The thank-you note before there is one: the note as it will stand, its example faint, so opening it moves nothing. */
export function RestingThankYou({ name, firstName, avatarUrl }: { name: string; firstName: string; avatarUrl: string | null }) {
  const textarea = useGrowingTextarea("");
  return (
    <ThankYouCard name={name} firstName={firstName} avatarUrl={avatarUrl}>
      {/* The same box as the note's field, so its example wraps the same way; only a picture of it. */}
      <textarea
        ref={textarea}
        aria-hidden
        tabIndex={-1}
        readOnly
        rows={1}
        placeholder={THANK_YOU_PLACEHOLDER}
        className={`${THANK_YOU_TEXT} pointer-events-none`}
      />
    </ThankYouCard>
  );
}

type TokenRow = { key: number; text: string };

/**
 * "Where the tokens go" as a short list: one box per line, up to 6, each up to 100 characters. Enter starts the next
 * line, Backspace in an empty box removes it, and pasted lines fill boxes of their own. A page saved before the list
 * can hold more or longer lines; they're all shown, flagged, and nothing is cut: the creator decides what goes.
 */
export function TokenUseField({
  defaultValue,
  onValueChange,
}: {
  defaultValue: string;
  onValueChange?: (text: string) => void;
}) {
  const id = useId();
  const [rows, setRows] = useState<TokenRow[]>(() => {
    const items = tokenUseItems(defaultValue);
    return (items.length ? items : [""]).map((text, key) => ({ key, text }));
  });
  const nextKey = useRef(rows.length);
  const inputs = useRef(new Map<number, HTMLInputElement>());
  // Where the cursor goes once the rows have changed: the row's key, at the end of its text or at a given spot.
  const focusNext = useRef<{ key: number; at?: number } | null>(null);

  const lines = rows.map((row) => row.text.trim()).filter(Boolean);
  const value = lines.join("\n");
  const over = Math.max(0, rows.length - TOKEN_USE_MAX_ITEMS);
  const full = rows.length >= TOKEN_USE_MAX_ITEMS && rows.every((row) => row.text.trim());

  useEffect(() => {
    rows.forEach((row, i) => {
      const input = inputs.current.get(row.key);
      if (!input) return;
      const problem = tokenUseLineProblem(row.text) ?? (i >= TOKEN_USE_MAX_ITEMS ? `Your page shows up to ${TOKEN_USE_MAX_ITEMS} lines here.` : "");
      input.setCustomValidity(problem);
    });
    const target = focusNext.current;
    focusNext.current = null;
    if (!target) return;
    const input = inputs.current.get(target.key);
    if (!input) return;
    input.focus();
    const at = target.at ?? input.value.length;
    input.setSelectionRange(at, at);
  }, [rows]);

  const commit = (next: TokenRow[]) => {
    setRows(next);
    onValueChange?.(
      next
        .map((row) => row.text.trim())
        .filter(Boolean)
        .join("\n"),
    );
  };
  const row = (text: string): TokenRow => ({ key: nextKey.current++, text });
  const edit = (key: number, text: string) => commit(rows.map((r) => (r.key === key ? { ...r, text } : r)));
  const insertAfter = (index: number, texts: string[]) => {
    const added = texts.map(row);
    commit([...rows.slice(0, index + 1), ...added, ...rows.slice(index + 1)]);
    focusNext.current = { key: added[added.length - 1].key };
  };
  const remove = (index: number) => {
    const gone = rows[index];
    if (rows.length === 1) {
      commit([{ ...gone, text: "" }]);
      focusNext.current = { key: gone.key };
      return;
    }
    const next = rows.filter((_, i) => i !== index);
    commit(next);
    focusNext.current = { key: next[Math.max(0, index - 1)].key };
  };
  const addIdea = (idea: string) => {
    const empty = rows.find((r) => !r.text.trim());
    if (empty) {
      edit(empty.key, idea);
      return;
    }
    if (rows.length < TOKEN_USE_MAX_ITEMS) commit([...rows, row(idea)]);
  };
  const has = (idea: string) => lines.some((line) => line.toLowerCase() === idea.toLowerCase());

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex items-baseline justify-between gap-4">
          <p id={`${id}-label`} className="label mb-0">
            What will the tokens pay for?
          </p>
          <p className="shrink-0 text-xs tabular-nums text-muted">
            {lines.length} of {TOKEN_USE_MAX_ITEMS}
          </p>
        </div>
        <ol aria-labelledby={`${id}-label`} className="space-y-2">
          {rows.map((r, i) => {
            const length = Array.from(r.text.trim()).length;
            const problem = tokenUseLineProblem(r.text) ?? (i >= TOKEN_USE_MAX_ITEMS ? `Your page shows up to ${TOKEN_USE_MAX_ITEMS} lines here. Remove this one or another.` : null);
            const errorId = `${id}-${r.key}-error`;
            return (
              <li key={r.key} className="rise-in">
                <div className={`${group(Boolean(problem))} overflow-hidden`}>
                  <span
                    aria-hidden
                    className={`grid w-10 shrink-0 place-items-center self-stretch border-r text-xs font-semibold tabular-nums transition ${
                      r.text.trim() && !problem ? "border-iris/25 bg-lilac-soft text-ink" : "border-line bg-paper/70 text-ink/45"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <input
                    ref={(node) => {
                      if (node) inputs.current.set(r.key, node);
                      else inputs.current.delete(r.key);
                    }}
                    value={r.text}
                    // A line saved before the limit can be longer; it can be shortened, not lengthened.
                    maxLength={Math.max(TOKEN_USE_ITEM_MAX_LENGTH, r.text.length)}
                    aria-label={`Line ${i + 1}`}
                    aria-invalid={problem ? true : undefined}
                    aria-describedby={problem ? errorId : undefined}
                    placeholder={i === 0 ? "Claude Code for the v2 refactor" : "Something else the tokens pay for"}
                    onChange={(e) => {
                      const text = e.target.value;
                      // Typing past the limit stops at it; a longer line from before only shrinks.
                      if (Array.from(text).length > TOKEN_USE_ITEM_MAX_LENGTH && text.length > r.text.length) return;
                      edit(r.key, text);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing && r.text.trim() && rows.length < TOKEN_USE_MAX_ITEMS) {
                        e.preventDefault();
                        insertAfter(i, [""]);
                      }
                      if (e.key === "Backspace" && !r.text && rows.length > 1) {
                        e.preventDefault();
                        remove(i);
                      }
                    }}
                    onPaste={(e) => {
                      const pasted = tokenUseItems(e.clipboardData.getData("text"));
                      if (pasted.length < 2) return;
                      // Several lines pasted: the first goes here, the rest get boxes of their own below it.
                      e.preventDefault();
                      const input = e.currentTarget;
                      const start = input.selectionStart ?? r.text.length;
                      const end = input.selectionEnd ?? r.text.length;
                      const here = `${r.text.slice(0, start)}${pasted[0]}${r.text.slice(end)}`;
                      const added = pasted.slice(1).map(row);
                      const next = rows.map((x) => (x.key === r.key ? { ...x, text: here } : x));
                      commit([...next.slice(0, i + 1), ...added, ...next.slice(i + 1)]);
                      focusNext.current = { key: added[added.length - 1].key };
                    }}
                    onInvalid={(e) => {
                      // The message under the box says what's wrong; no browser bubble on top of it.
                      e.preventDefault();
                    }}
                    className="w-full min-w-0 bg-transparent py-2.5 pl-3 pr-2 text-sm text-ink outline-none placeholder:text-zinc-400"
                  />
                  {length >= TOKEN_USE_ITEM_MAX_LENGTH - 20 && (
                    <span
                      aria-hidden
                      className={`shrink-0 pr-1 text-xs tabular-nums ${length > TOKEN_USE_ITEM_MAX_LENGTH ? "font-semibold text-red-600" : "text-muted"}`}
                    >
                      {length}/{TOKEN_USE_ITEM_MAX_LENGTH}
                    </span>
                  )}
                  {(r.text || rows.length > 1) && (
                    <button
                      type="button"
                      onClick={() => remove(i)}
                      aria-label={`Remove line ${i + 1}`}
                      title="Remove"
                      className="mr-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-ink/40 transition hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-iris"
                    >
                      <SolidGlyph name="x" className="size-3" />
                    </button>
                  )}
                </div>
                {problem && (
                  <Message id={errorId} className="mt-2">
                    {problem}
                  </Message>
                )}
              </li>
            );
          })}
        </ol>
        {rows.length < TOKEN_USE_MAX_ITEMS && (
          <button
            type="button"
            onClick={() => insertAfter(rows.length - 1, [""])}
            className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-iris/30 text-sm font-semibold text-ink/70 transition hover:border-iris hover:bg-lilac-soft/50 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris"
          >
            <SolidGlyph name="plus" className="size-3 text-iris" />
            Add a line
          </button>
        )}
        {over > 0 && (
          <Message className="mt-2">
            Your page shows up to {TOKEN_USE_MAX_ITEMS} lines here. Remove {over === 1 ? "one line" : `${over} lines`} to save.
          </Message>
        )}
        <input type="hidden" name="tokenUse" value={value} />
      </div>
      <div>
        <p className="mb-2.5 text-xs font-medium text-muted">Need ideas? Tap to add one.</p>
        <div className="flex flex-wrap gap-2">
          {TOKEN_IDEAS.map((idea) => {
            const added = has(idea);
            return (
              <button
                key={idea}
                type="button"
                disabled={added || full}
                onClick={() => addIdea(idea)}
                className={`inline-flex items-center gap-1.5 rounded-full border py-1.5 pl-2 pr-3 text-xs font-medium transition duration-200 ${
                  added
                    ? "cursor-default border-iris bg-lilac-soft text-ink"
                    : "border-line bg-white text-ink/70 hover:border-ink/30 hover:text-ink disabled:cursor-default disabled:opacity-45 disabled:hover:border-line disabled:hover:text-ink/70"
                }`}
              >
                <span className={`grid size-4 place-items-center rounded-full ${added ? "bg-iris text-white" : "bg-paper text-ink"}`}>
                  <Glyph name={added ? "check" : "plus"} strokeWidth={3} className="size-2.5" />
                </span>
                {idea}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The goal amounts offered as tiles, like the support card's; any other amount goes in Other. */
const GOAL_TILES = [10, 25, 50] as const;
/** The goal a new one starts at. */
export const GOAL_START_UNITS = 10;

/** A goal amount as the support card shows one: the tokens, and under them what they come to in dollars. */
const amountTile = (active: boolean) =>
  `flex h-[60px] min-w-0 flex-col items-center justify-center rounded-xl border text-center transition duration-200 ${
    active ? "border-iris bg-lilac-soft ring-4 ring-iris/10" : "border-line bg-white hover:border-ink/30"
  }`;

export function GoalField({
  defaultValue,
  defaultPeriod = "one-time",
  startAt = null,
  onValueChange,
  onPeriodChange,
  onRemove,
}: {
  defaultValue: number | null;
  defaultPeriod?: GoalPeriod;
  /** For a part with no goal yet: the amount it starts at once it opens (picked for the creator, so it counts as a change). */
  startAt?: number | null;
  onValueChange?: (units: number | null) => void;
  onPeriodChange?: (period: GoalPeriod) => void;
  /** After "Remove goal": the part goes back to how it stands without one. */
  onRemove?: () => void;
}) {
  const tiles = GOAL_TILES as readonly number[];
  // Which tile is picked. Typing a preset's number in the custom tile keeps the custom tile picked.
  const [mode, setMode] = useState<"none" | "preset" | "custom">(
    defaultValue === null ? "none" : tiles.includes(defaultValue) ? "preset" : "custom",
  );
  const [text, setText] = useState(defaultValue === null ? "" : String(defaultValue));
  const [period, setPeriod] = useState<GoalPeriod>(defaultPeriod);
  const enabled = mode !== "none" && text !== "";
  const parsed = parseGoalUnits(text);
  const units = enabled && "units" in parsed ? parsed.units : null;
  const isCustom = mode === "custom";

  const choose = (next: "none" | "preset" | "custom", value: string) => {
    setMode(next);
    setText(value);
    const result = parseGoalUnits(value);
    onValueChange?.(next !== "none" && value !== "" && "units" in result ? result.units : null);
  };

  // A new goal starts at an amount rather than at nothing. Picked after the first render, so the form first reads
  // as saved (no goal) and the goal counts as a change.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || defaultValue !== null || startAt === null) return;
    started.current = true;
    choose(tiles.includes(startAt) ? "preset" : "custom", String(startAt));
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-5">
      <input type="hidden" name="goal" value={enabled ? text : ""} />
      <input type="hidden" name="goalPeriod" value={period} />
      <div>
        <p id="goal-label" className="label">
          Tokens to raise
        </p>
        <div role="group" aria-labelledby="goal-label" className="grid grid-cols-4 gap-2">
          {tiles.map((preset) => {
            const active = mode === "preset" && units === preset;
            return (
              <button key={preset} type="button" aria-pressed={active} onClick={() => choose("preset", String(preset))} className={amountTile(active)}>
                <span className="font-display text-lg font-semibold leading-none tracking-[-0.04em] text-ink">{formatTokens(preset)}</span>
                <span className={`mt-1 text-[11px] font-medium ${active ? "text-iris" : "text-muted"}`}>{formatUsd(supportCents(preset))}</span>
              </button>
            );
          })}
          <label className={`${amountTile(isCustom)} cursor-text`}>
            <span className="flex items-baseline justify-center font-display text-lg font-semibold leading-none tracking-[-0.04em] max-[360px]:text-base">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={String(GOAL_MAX_UNITS).length}
                autoComplete="off"
                aria-label="Custom goal in millions of tokens"
                placeholder="Other"
                value={isCustom ? text : ""}
                onChange={(e) => choose("custom", e.target.value.replace(/\D/g, ""))}
                style={{ width: isCustom && text ? `${text.length + 0.2}ch` : "4.6ch" }}
                className="min-w-0 bg-transparent text-center text-ink outline-none placeholder:font-sans placeholder:text-[13px] placeholder:font-semibold placeholder:tracking-normal placeholder:text-muted"
              />
              {isCustom && text && "M"}
            </span>
            {isCustom && units && <span className="mt-1 text-[11px] font-medium text-iris">{formatUsd(supportCents(units))}</span>}
          </label>
        </div>
        {enabled && "error" in parsed && text !== "" ? (
          <Message className="mt-2">{parsed.error}</Message>
        ) : (
          <p className="mt-2 text-xs text-muted">In millions of AI tokens. Pick one or type your own.</p>
        )}
      </div>
      {enabled && (
        <div>
          <p id="goal-period-label" className="label">
            Resets
          </p>
          <div role="group" aria-labelledby="goal-period-label" className="grid grid-cols-2 gap-2">
            {GOAL_PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={period === p}
                onClick={() => {
                  setPeriod(p);
                  onPeriodChange?.(p);
                }}
                className={tile(period === p)}
              >
                {p === "monthly" ? "Monthly" : "Never"}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            {period === "monthly"
              ? "Counts support confirmed this calendar month (UTC), then starts over on the 1st."
              : "Counts all support from the day you set it."}
          </p>
        </div>
      )}
      {enabled && (
        <button
          type="button"
          onClick={() => {
            choose("none", "");
            onRemove?.();
          }}
          className="text-[13px] font-semibold text-muted underline decoration-ink/20 underline-offset-4 transition hover:text-ink hover:decoration-ink"
        >
          Remove goal
        </button>
      )}
    </div>
  );
}

/** Raw text per network, as typed. */
export type SocialDraft = Partial<Record<SocialKey, string>>;

export function socialsFromDraft(draft: SocialDraft): Socials {
  const socials: Socials = {};
  for (const n of SOCIAL_NETWORKS) {
    const result = normalizeSocial(n.key, draft[n.key] ?? "");
    if ("url" in result && result.url) socials[n.key] = result.url;
  }
  return socials;
}

export function SocialFields({
  defaultValue,
  onValueChange,
}: {
  defaultValue: Socials;
  onValueChange?: (socials: Socials) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<SocialDraft>(() =>
    Object.fromEntries(SOCIAL_NETWORKS.map((n) => [n.key, socialInputValue(n.key, defaultValue[n.key])])),
  );
  const [checked, setChecked] = useState<Partial<Record<SocialKey, boolean>>>({});

  return (
    // One row per network: the logo in a fixed slot, the fixed part of the address, then what the creator types.
    // The logo names the network; the label is there for screen readers.
    <div className="space-y-2">
      {SOCIAL_NETWORKS.map((n) => {
        const value = draft[n.key] ?? "";
        const result = normalizeSocial(n.key, value);
        const error = checked[n.key] && "error" in result ? result.error : null;
        const filled = value.trim() !== "" && !error;
        const inputId = `${id}-${n.key}`;
        return (
          <div key={n.key}>
            <label htmlFor={inputId} className="sr-only">
              {n.label}
            </label>
            <div title={n.label} className={`${group(Boolean(error))} overflow-hidden`}>
              <span
                className={`grid w-11 shrink-0 place-items-center self-stretch border-r transition max-[360px]:w-9 ${
                  filled ? "border-iris/25 bg-lilac-soft text-ink" : "border-line bg-paper/70 text-ink/55"
                }`}
              >
                <SocialIcon network={n.key} className="size-4" />
              </span>
              {n.prefix && (
                <span className="select-none whitespace-nowrap pl-3 text-sm text-muted max-[360px]:pl-2 max-[360px]:text-xs">
                  {n.prefix}
                </span>
              )}
              <input
                id={inputId}
                name={`social_${n.key}`}
                value={value}
                maxLength={200}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={n.placeholder}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${inputId}-error` : undefined}
                onChange={(e) => {
                  const next = { ...draft, [n.key]: e.target.value };
                  setDraft(next);
                  onValueChange?.(socialsFromDraft(next));
                }}
                onBlur={() => setChecked((c) => ({ ...c, [n.key]: true }))}
                className={`w-full min-w-0 bg-transparent py-2.5 pr-3.5 text-sm text-ink outline-none placeholder:text-zinc-400 max-[360px]:pr-1.5 ${n.prefix ? "" : "pl-3"}`}
              />
            </div>
            {error && (
              <Message id={`${inputId}-error`} className="mt-2">
                {error}
              </Message>
            )}
          </div>
        );
      })}
    </div>
  );
}
