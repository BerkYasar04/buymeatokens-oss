import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CreatorPageBody, EDITABLE_PARTS, type CreatorPageModel } from "../src/components/creator-page";
import type { RepoStats } from "../src/lib/github";
import { draftPage, keptName, nameBase, settleSave, type FormRevision, type PageDraft } from "../src/lib/page-draft";
import type { Socials } from "../src/lib/socials";

const EMPTY: CreatorPageModel = {
  username: "maker",
  name: "Maker",
  avatarUrl: null,
  bio: "",
  tokenUse: "",
  thankYou: "",
  projectUrl: null,
  projectName: null,
  socials: {} as Socials,
  goal: null,
  lifetimeFreeAt: null,
  contributor: false,
  stats: { units: 0, supporters: 0 },
  repo: null,
  supporters: [],
  payments: { cardEnabled: false, paypalEnabled: true, usdcAddress: null, disabledReason: null },
};

const STATS = { stars: 12, forks: 3, openIssues: 1, pullRequests: 0, description: "", language: "TypeScript", pushedAt: null } as unknown as RepoStats;
const FULL: CreatorPageModel = {
  ...EMPTY,
  bio: "Docs from code.",
  tokenUse: "- Drafting docs\n- Reviews",
  thankYou: "Thanks!",
  projectUrl: "https://github.com/maker/docsmith",
  projectName: "docsmith",
  repo: STATS,
  socials: { github: "https://github.com/maker" } as Socials,
  goal: { units: 50, reached: 20, period: "monthly" },
};

describe("the creator page body", () => {
  it("shows nothing for empty parts on the public page, with no editing marks", () => {
    const html = renderToStaticMarkup(<CreatorPageBody page={EMPTY} />);
    for (const absent of ["About", "Where the tokens go", "Find Maker on", "Pinned note", "Token goal", "dashed", 'aria-label="Edit', "Add</"]) {
      expect(html).not.toContain(absent);
    }
    expect(html).toContain("lg:sticky");
  });

  it("hands every editable part to the editor, empty ones too, and pins the side column unless told not to", () => {
    const seen: string[] = [];
    const html = renderToStaticMarkup(
      <CreatorPageBody
        page={EMPTY}
        preview
        edit={(part, content) => {
          seen.push(`${part}:${content ? "filled" : "empty"}`);
          return <div data-part={part} />;
        }}
      />,
    );
    // The photo (or initials) and the name are always there; the rest of an empty page is empty.
    expect(seen.sort()).toEqual(EDITABLE_PARTS.map((p) => `${p}:${p === "name" || p === "avatar" ? "filled" : "empty"}`).sort());
    expect(html).toContain("lg:sticky");
    expect(renderToStaticMarkup(<CreatorPageBody page={EMPTY} preview pinned={false} edit={(_p, c) => c} />)).not.toContain("lg:sticky");

    seen.length = 0;
    renderToStaticMarkup(
      <CreatorPageBody
        page={FULL}
        preview
        edit={(part, content) => {
          seen.push(`${part}:${content ? "filled" : "empty"}`);
          return content;
        }}
      />,
    );
    expect(seen.every((s) => s.endsWith(":filled"))).toBe(true);
  });
});

describe("the page with unsaved changes", () => {
  it("shows what's typed, and what's saved where the typed value couldn't be saved", () => {
    expect(draftPage(FULL, { name: "  New name " }).name).toBe("New name");
    expect(draftPage(FULL, { name: "   " }).name).toBe("Maker");
    expect(draftPage(FULL, { bio: "Typed." }).bio).toBe("Typed.");
    expect(draftPage(FULL, { tokenUse: "" }).tokenUse).toBe("");
    expect(draftPage(FULL, { thankYou: "  Hi  " }).thankYou).toBe("Hi");
    expect(draftPage(FULL, { socials: {} as Socials }).socials).toEqual({});
    // Nothing typed: the saved page as it is.
    expect(draftPage(FULL, {})).toEqual(FULL);
  });

  it("keeps a repo's numbers for the same repo and drops them for another until they're fetched", () => {
    const same = draftPage(FULL, { project: { url: "github.com/Maker/Docsmith", name: "Docs" } });
    expect(same).toMatchObject({ projectUrl: "https://github.com/Maker/Docsmith", projectName: "Docs", repo: STATS });
    const other = draftPage(FULL, { project: { url: "github.com/maker/other", name: "" } });
    expect(other).toMatchObject({ projectUrl: "https://github.com/maker/other", projectName: "other", repo: null });
    expect(draftPage(FULL, { project: { url: "github.com/maker/other", name: "-" } }, STATS)).toMatchObject({ projectName: "other", repo: STATS });
    // A link that isn't a repo shows the saved project; an empty one shows none.
    expect(draftPage(FULL, { project: { url: "https://youtube.com/watch?v=x", name: "x" } }).projectUrl).toBe(FULL.projectUrl);
    expect(draftPage(FULL, { project: { url: "", name: "" } })).toMatchObject({ projectUrl: null, projectName: null, repo: null });
  });

  it("shows a goal with what's been raised so far, and no goal card for no goal", () => {
    expect(draftPage(FULL, { goal: { units: 80, period: "one-time" } }).goal).toEqual({ units: 80, reached: 20, period: "one-time" });
    expect(draftPage(FULL, { goal: { units: null, period: "monthly" } }).goal).toBeNull();
    expect(draftPage(EMPTY, { goal: { units: 10, period: "monthly" } }).goal).toEqual({ units: 10, reached: 0, period: "monthly" });
  });
});

describe("a save that lands after more typing", () => {
  const about = (revision: Partial<FormRevision<"about">>): FormRevision<"about"> => ({ part: "about", key: "bio", first: "Docs from code.", now: "A", ...revision });

  it("keeps what was typed while the response was on its way, and still counts it as unsaved", () => {
    // A was sent, B was typed while waiting, then the response for A arrives.
    const result = settleSave({ bio: "B" }, [about({ sent: "A", now: "B" })], { sent: "Maker", typed: undefined });
    expect(result).toMatchObject({ draft: { bio: "B" }, cleared: [], rebased: ["about"], unsaved: true });
  });

  it("ends clean when nothing changed after Save", () => {
    const result = settleSave({ bio: "A", name: "New name" }, [about({ sent: "A", now: "A" })], { sent: "New name", typed: "New name" });
    expect(result).toEqual({ draft: {}, cleared: ["about"], rebased: [], keepPhoto: false, unsaved: false });
  });

  it("puts away what was sent and keeps only the part edited since", () => {
    const thanks: FormRevision<"thank-you"> = { part: "thank-you", key: "thankYou", first: "Thanks!", now: "Hi", sent: "Hi" };
    const result = settleSave({ bio: "B", thankYou: "Hi" }, [about({ sent: "A", now: "B" }), thanks], { sent: "Maker", typed: undefined });
    expect(result).toMatchObject({ draft: { bio: "B" }, cleared: ["thank-you"], rebased: ["about"], unsaved: true });
  });

  it("counts a name typed after Save, or a part nobody sent, as unsaved", () => {
    expect(settleSave({ name: "Later" }, [], { sent: "Maker", typed: "Later" }).unsaved).toBe(true);
    expect(settleSave({ tokenUse: "x" }, [about({ part: "about", key: "tokenUse", now: "x" })], { sent: "Maker", typed: undefined }).unsaved).toBe(true);
  });
});

// Not mounted-editor tests: the repo has no DOM library, so there is no way to render the editor and click through it.
// This drives the same pure functions the editor calls, in the editor's order, around a real deferred response.
describe("edits made while a save is waiting for its response", () => {
  const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
  };

  /** The editor's save flow around `settleSave`: Save takes a snapshot, typing and picking go on, the response settles. */
  function editor(initialName: string) {
    const state = { savedName: initialName, draft: {} as PageDraft, photo: null as Blob | null, sending: null as null | { name: string; photo: Blob | null } };
    const response = deferred();
    const nameChanged = () => state.draft.name !== undefined && state.draft.name.trim() !== "" && state.draft.name.trim() !== state.savedName;
    return {
      state,
      response,
      nameChanged,
      /** NameEditor's keep, against what the editor passes it. */
      type: (name: string) => {
        const kept = keptName(name, nameBase(state.savedName, state.sending !== null));
        state.draft = { ...state.draft, name: kept };
        if (kept === undefined) delete state.draft.name;
      },
      pick: (photo: Blob) => (state.photo = photo),
      /** Save: take the snapshot, wait for the response; the page has the sent name once it is in. */
      save: async () => {
        const name = nameChanged() ? state.draft.name!.trim() : state.savedName;
        state.sending = { name, photo: state.photo };
        await response.promise;
        state.savedName = name;
      },
      settle: () => {
        const sending = state.sending!;
        const result = settleSave(state.draft, [], { sent: sending.name, typed: state.draft.name }, { sent: sending.photo, now: state.photo });
        state.sending = null;
        state.draft = result.draft;
        if (!result.keepPhoto) state.photo = null;
        return result;
      },
    };
  }

  it("keeps a name typed back to the old saved name after Save sent another one", async () => {
    const page = editor("Original");
    page.type("Sent");
    const saving = page.save();
    page.type("Original"); // changed back and blurred before the response
    page.response.resolve();
    await saving;
    expect(page.settle().unsaved).toBe(true);
    expect(page.state.draft.name).toBe("Original");
    // Against the saved "Sent" it is a change, so the next Save sends it.
    expect(page.nameChanged()).toBe(true);
  });

  it("ends clean when the name was not touched again, or was typed back to what was sent", async () => {
    for (const again of [null, "Sent"]) {
      const page = editor("Original");
      page.type("Sent");
      const saving = page.save();
      if (again) page.type(again);
      page.response.resolve();
      await saving;
      expect(page.settle()).toMatchObject({ unsaved: false, draft: {} });
      expect(page.nameChanged()).toBe(false);
    }
  });

  it("keeps a photo applied while a text-only save is waiting, and the next save has it", async () => {
    const page = editor("Original");
    const photo = new Blob(["new"], { type: "image/webp" });
    page.type("Sent");
    const saving = page.save(); // no photo in this one
    page.pick(photo);
    page.response.resolve();
    await saving;
    expect(page.settle()).toMatchObject({ keepPhoto: true, unsaved: true });
    expect(page.state.photo).toBe(photo);
  });

  it("puts away the photo that was sent, and a different one picked while waiting stays", async () => {
    const sent = new Blob(["sent"], { type: "image/webp" });
    const later = new Blob(["later"], { type: "image/webp" });
    const done = editor("Original");
    done.pick(sent);
    const first = done.save();
    done.response.resolve();
    await first;
    expect(done.settle()).toMatchObject({ keepPhoto: false, unsaved: false });
    expect(done.state.photo).toBeNull();

    const page = editor("Original");
    page.pick(sent);
    const second = page.save();
    page.pick(later);
    page.response.resolve();
    await second;
    expect(page.settle()).toMatchObject({ keepPhoto: true, unsaved: true });
    expect(page.state.photo).toBe(later);
  });
});
