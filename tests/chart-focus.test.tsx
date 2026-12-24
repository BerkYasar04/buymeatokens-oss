import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// No DOM here: useState is backed by an array, the card is called as a function, and its bar handlers are driven
// the way the browser fires them. That is enough to follow what the details above the chart show.
const slots = vi.hoisted(() => ({ values: [] as unknown[], next: 0 }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useId: () => "id",
  useState: (initial: unknown) => {
    const i = slots.next++;
    if (i >= slots.values.length) slots.values.push(initial);
    return [slots.values[i], (v: unknown) => (slots.values[i] = v)];
  },
}));

const { EarningsCard } = await import("../src/app/dashboard/earnings-card");
const { VisitsCard } = await import("../src/app/dashboard/analytics/visits-card");

type Props = Record<string, any>;

/** Every element of the returned tree, without rendering child components. */
function walk(node: ReactNode, out: ReactElement<Props>[] = []) {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === "object" && "props" in node) {
    const el = node as ReactElement<Props>;
    out.push(el);
    walk(el.props.children, out);
  }
  return out;
}

const start = (i: number) => Date.UTC(2026, i, 1);
const totals = { views: 1000, visitors: 999, starts: 0, supported: 0, cents: 0 };
const cards = {
  earnings: () =>
    EarningsCard({
      history: {
        months: Array.from({ length: 12 }, (_, i) => ({ start: start(i), cents: (i + 1) * 100, units: 1, count: 1 })),
        days: [],
      },
      lifetime: { cents: 0, units: 0, supporters: 0 },
      now: start(11),
    }),
  visitors: () =>
    VisitsCard({
      range: "12m",
      buckets: Array.from({ length: 12 }, (_, i) => ({ start: start(i), visitors: i + 1, views: i + 1, starts: 0 })),
      totals,
      previous: totals,
    }),
};

beforeEach(() => {
  slots.values = [];
});

describe.each(Object.entries(cards))("the %s chart with keyboard and pointer together", (_, card) => {
  const render = () => {
    slots.next = 0;
    const all = walk(card());
    return {
      group: all.find((e) => e.props.role === "group" && e.props.onMouseLeave)!.props,
      bars: all.filter((e) => e.type === "button" && e.props.onMouseEnter).map((e) => e.props),
      // The large figure above the chart: its own text, or the value handed to Figure.
      figure: String(
        all.find((e) => String(e.props.className ?? "").includes("display"))?.props.children ?? "",
      ),
    };
  };
  const focus = (i: number, byKeyboard = true) =>
    render().bars[i].onFocus({ currentTarget: { matches: () => byKeyboard } });
  const hover = (i: number) => render().bars[i].onMouseEnter();
  const leave = () => render().group.onMouseLeave();

  it("returns to the focused bar, not the range totals, when the pointer leaves", () => {
    const range = render().figure;
    focus(2);
    const focused = render().figure;
    expect(focused).not.toBe(range);
    hover(7);
    expect(render().figure).not.toBe(focused);
    leave();
    expect(render().figure).toBe(focused);
  });

  it("shows the totals again once focus has left the chart", () => {
    const range = render().figure;
    focus(2);
    render().bars[2].onBlur();
    expect(render().figure).toBe(range);
  });

  it("lets the keyboard take over from a resting pointer", () => {
    focus(2);
    const focused = render().figure;
    leave();
    hover(7);
    focus(2);
    expect(render().figure).toBe(focused);
  });

  it("does not keep a clicked bar after the pointer leaves", () => {
    const range = render().figure;
    hover(4);
    focus(4, false);
    expect(render().figure).not.toBe(range);
    leave();
    expect(render().figure).toBe(range);
  });
});
