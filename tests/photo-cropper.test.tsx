import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

// No DOM here: the cropper is called as a function with its hooks backed by arrays, its frame is a stand-in with a
// width, and "Use photo" draws on a fake canvas that records which part of the photo it was given.
const hooks = vi.hoisted(() => ({
  state: [] as unknown[],
  refs: [] as { current: unknown }[],
  layout: [] as (() => void)[],
  nextState: 0,
  nextRef: 0,
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useId: () => "id",
  useState: (initial: unknown) => {
    const i = hooks.nextState++;
    if (i >= hooks.state.length) hooks.state.push(initial);
    return [hooks.state[i], (v: unknown) => (hooks.state[i] = v)];
  },
  useRef: (initial: unknown) => (hooks.refs[hooks.nextRef++] ??= { current: initial }),
  useEffect: () => {},
  useLayoutEffect: (run: () => void) => hooks.layout.push(run),
}));
vi.mock("react-dom", () => ({ createPortal: (node: unknown) => node }));

const { PhotoCropper } = await import("../src/app/dashboard/settings/photo-cropper");

type Props = Record<string, any>;
function walk(node: ReactNode, out: ReactElement<Props>[] = []) {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === "object" && "props" in node) {
    const el = node as ReactElement<Props>;
    out.push(el);
    walk(el.props.children, out);
  }
  return out;
}

/** A 1000×500 photo dragged to its right edge in a frame `before` pixels wide, saved after it became `after`. */
async function savedCrop(before: number, after: number) {
  hooks.state = [];
  hooks.refs = [];
  let resized = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const drawImage = vi.fn();
  vi.stubGlobal("document", {
    body: {},
    createElement: () => ({
      getContext: () => ({ drawImage }),
      toBlob: (done: (b: Blob) => void, type: string) => done(new Blob([], { type })),
    }),
  });

  const frame = { clientWidth: before, setPointerCapture: () => {} };
  const render = () => {
    hooks.nextState = hooks.nextRef = 0;
    hooks.layout = [];
    const all = walk(PhotoCropper({ file: new File([], "a.png"), onCancel: () => {}, onUse: () => {} }) as ReactNode);
    return {
      frame: all.find((e) => e.props["aria-roledescription"] === "photo frame")!.props,
      use: all.filter((e) => e.type === "button").at(-1)!.props,
    };
  };

  render();
  hooks.state[0] = { bitmap: { width: 1000, height: 500 }, url: "blob:a" };
  render();
  hooks.refs[1].current = frame;
  hooks.layout.forEach((run) => run());
  const at = (clientX: number) => ({ pointerId: 1, clientX, clientY: 0, currentTarget: frame });
  render().frame.onPointerDown(at(0));
  render().frame.onPointerMove(at(10_000));

  frame.clientWidth = after;
  resized();
  await render().use.onClick();
  vi.unstubAllGlobals();
  const [, sx, sy, width, height] = drawImage.mock.calls[0];
  return { sx, sy, width, height };
}

describe("the photo cropper when its frame changes size", () => {
  it.each([
    ["shrinks", 288, 240],
    ["grows", 240, 288],
  ])("keeps a crop at the photo's edge where it was when the frame %s", async (_, before, after) => {
    const edge = { sx: expect.closeTo(0), sy: expect.closeTo(0), width: expect.closeTo(500), height: expect.closeTo(500) };
    expect(await savedCrop(before, before)).toEqual(edge);
    expect(await savedCrop(before, after)).toEqual(edge);
  });
});
