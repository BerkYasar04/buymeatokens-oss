import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { nextSegmentedIndex, Segmented } from "../src/components/readme-preview";

// A radio group has one tab stop: only the selected option is reached with Tab; the others are reached with the arrow keys.

// No DOM environment is set up in this repo, so the Segmented tests call the component directly. useRef is replaced
// with a plain object whose `current` is the fake buttons below, which lets the tests record focus() calls.
const refs = vi.hoisted(() => ({ buttons: [] as { focus: () => void }[] }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useRef: () => ({ current: refs.buttons }) };
});

type ButtonProps = { tabIndex: number; onKeyDown: (e: KeyEventLike) => void };
type KeyEventLike = { key: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; preventDefault: () => void };

const options = [
  { key: "button", label: "Button" },
  { key: "flat", label: "Flat" },
  { key: "plain", label: "Plain" },
];

function mount(value: string) {
  const onChange = vi.fn();
  const focused: number[] = [];
  refs.buttons = options.map((_, i) => ({ focus: () => focused.push(i) }));
  const tree = Segmented({ label: "Badge shape", value, options, onChange }) as ReactElement<{
    children: ReactElement<ButtonProps>[];
  }>;
  return { buttons: tree.props.children, onChange, focused };
}

function press(button: ReactElement<ButtonProps>, event: Partial<KeyEventLike> & { key: string }) {
  const preventDefault = vi.fn();
  button.props.onKeyDown({ preventDefault, ...event });
  return preventDefault;
}

describe("nextSegmentedIndex", () => {
  it("moves forward with Right and Down and back with Left and Up", () => {
    expect(nextSegmentedIndex(0, "ArrowRight", 3)).toBe(1);
    expect(nextSegmentedIndex(1, "ArrowDown", 3)).toBe(2);
    expect(nextSegmentedIndex(2, "ArrowLeft", 3)).toBe(1);
    expect(nextSegmentedIndex(1, "ArrowUp", 3)).toBe(0);
  });

  it("wraps from the last option to the first and from the first to the last", () => {
    expect(nextSegmentedIndex(2, "ArrowRight", 3)).toBe(0);
    expect(nextSegmentedIndex(2, "ArrowDown", 3)).toBe(0);
    expect(nextSegmentedIndex(0, "ArrowLeft", 3)).toBe(2);
    expect(nextSegmentedIndex(0, "ArrowUp", 3)).toBe(2);
  });

  it("ignores other keys", () => {
    expect(nextSegmentedIndex(0, "Tab", 3)).toBeUndefined();
    expect(nextSegmentedIndex(0, "Enter", 3)).toBeUndefined();
    expect(nextSegmentedIndex(0, "constructor", 3)).toBeUndefined();
  });
});

describe("Segmented", () => {
  it("gives only the selected radio a tab stop", () => {
    const html = renderToStaticMarkup(
      <Segmented
        label="Badge shape"
        value="button"
        options={[
          { key: "button", label: "Button" },
          { key: "flat", label: "Flat" },
          { key: "plain", label: "Plain" },
        ]}
        onChange={() => {}}
      />,
    );
    const radios = html.match(/<button[^>]*role="radio"[^>]*>/g) ?? [];
    const tabIndexes = radios.map((tag) => tag.match(/tabindex="(-?\d+)"/)?.[1]);
    expect(tabIndexes).toEqual(["0", "-1", "-1"]);
  });

  it("moves selection and focus with a plain arrow key and prevents the default", () => {
    const { buttons, onChange, focused } = mount("button");
    const preventDefault = press(buttons[0], { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("flat");
    expect(focused).toEqual([1]);
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: "Alt+ArrowLeft", key: "ArrowLeft", modifier: { altKey: true } },
    { name: "Alt+ArrowRight", key: "ArrowRight", modifier: { altKey: true } },
    { name: "Ctrl+ArrowDown", key: "ArrowDown", modifier: { ctrlKey: true } },
    { name: "Meta+ArrowUp", key: "ArrowUp", modifier: { metaKey: true } },
    { name: "Shift+ArrowRight", key: "ArrowRight", modifier: { shiftKey: true } },
  ])("leaves selection, focus and the default alone for $name", ({ key, modifier }) => {
    const { buttons, onChange, focused } = mount("button");
    const preventDefault = press(buttons[0], { key, ...modifier });
    expect(onChange).not.toHaveBeenCalled();
    expect(focused).toEqual([]);
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
