import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { nextBarIndex } from "../src/app/dashboard/chart-keys";
import { EarningsCard } from "../src/app/dashboard/earnings-card";
import { VisitsCard } from "../src/app/dashboard/analytics/visits-card";
import type { AnalyticsRange, FunnelTotals, VisitBucket } from "../src/lib/page-visits";
import type { Bucket } from "../src/lib/donations";

// The dashboard charts without a pointer: every bar is a named button, the chart is one Tab stop, and the small
// labels are readable on the night card. Static markup cannot press keys; nextBarIndex carries that decision.

const DAY = 86_400_000;
const TODAY = Date.UTC(2026, 11, 20);

const css = readFileSync(fileURLToPath(new URL("../src/app/globals.css", import.meta.url)), "utf8");
const night = css.match(/--color-night:\s*(#[0-9a-f]{6})/i)![1];

function luminance([r, g, b]: number[]) {
  const [R, G, B] = [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}
/** WCAG contrast of white text at `alpha` over the night card. */
function whiteOnNight(alpha: number) {
  const bg = [1, 3, 5].map((i) => parseInt(night.slice(i, i + 2), 16));
  const fg = bg.map((v) => 255 * alpha + v * (1 - alpha));
  const [a, b] = [luminance(fg), luminance(bg)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
/** The alpha of the white text colour on the row of axis labels under the bars. */
function axisAlpha(html: string) {
  const match = html.match(/<div[^>]*class="mt-2 flex[^"]*text-white\/(\d+)/);
  expect(match, "an axis row with a text-white/NN class").not.toBeNull();
  return Number(match![1]) / 100;
}

const bar = (html: string) => [...html.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>/g)].map((m) => ({ tag: m[0], name: m[1] }));
const tabStops = (html: string) => (html.match(/tabindex="0"/g) ?? []).length;

const months = (values: number[]): Bucket[] =>
  values.map((cents, i) => ({
    start: Date.UTC(2025, 0 + i, 1),
    cents,
    units: cents / 500,
    count: cents > 0 ? 1 + (i % 3) : 0,
  }));
const days = (values: number[]): Bucket[] =>
  values.map((cents, i) => ({ start: TODAY - (values.length - 1 - i) * DAY, cents, units: cents / 500, count: cents > 0 ? 2 : 0 }));

// 24 months, 60 days; the most recent 12 months / 30 days include zeros, first and last buckets with money.
const history = {
  months: months(Array.from({ length: 24 }, (_, i) => (i === 14 || i === 20 ? 0 : 500 * (i + 1)))),
  days: days(Array.from({ length: 60 }, (_, i) => (i % 7 === 0 ? 0 : 300 * i))),
};
const lifetime = { cents: 99_000, units: 200, supporters: 20 };

const NOW = TODAY;
const earnings = (h = history) => renderToStaticMarkup(<EarningsCard history={h} lifetime={lifetime} now={NOW} />);

const totals = (visitors: number): FunnelTotals => ({ views: visitors * 2, visitors, starts: 0, supported: 0, cents: 0 });
const visitBuckets = (count: number, monthly: boolean, values: (i: number) => number): VisitBucket[] =>
  Array.from({ length: count }, (_, i) => ({
    start: monthly ? Date.UTC(2026, i, 1) : TODAY - (count - 1 - i) * DAY,
    visitors: values(i),
    views: values(i) * 2,
    starts: values(i) > 2 ? 1 : 0,
  }));
const visits = (range: AnalyticsRange, values: (i: number) => number = (i) => (i % 4 === 1 ? 0 : i + 1)) => {
  const count = range === "7d" ? 7 : range === "30d" ? 30 : 12;
  const buckets = visitBuckets(count, range === "12m", values);
  const sum = buckets.reduce((t, b) => t + b.visitors, 0);
  return { buckets, html: renderToStaticMarkup(<VisitsCard range={range} buckets={buckets} totals={totals(sum)} previous={totals(0)} />) };
};

describe("nextBarIndex", () => {
  it("moves one bar with the arrow keys and stops at both ends", () => {
    expect(nextBarIndex("ArrowRight", 3, 12)).toBe(4);
    expect(nextBarIndex("ArrowLeft", 3, 12)).toBe(2);
    expect(nextBarIndex("ArrowRight", 11, 12)).toBe(11);
    expect(nextBarIndex("ArrowLeft", 0, 12)).toBe(0);
  });

  it("jumps to the first and last bar with Home and End", () => {
    expect(nextBarIndex("Home", 7, 12)).toBe(0);
    expect(nextBarIndex("End", 7, 12)).toBe(11);
  });

  it("leaves other keys, an empty chart and a single bar alone", () => {
    expect(nextBarIndex("Tab", 3, 12)).toBeNull();
    expect(nextBarIndex("ArrowUp", 3, 12)).toBeNull();
    expect(nextBarIndex("Enter", 3, 12)).toBeNull();
    expect(nextBarIndex("ArrowRight", 0, 0)).toBeNull();
    expect(nextBarIndex("ArrowRight", 0, 1)).toBe(0);
    expect(nextBarIndex("End", 0, 1)).toBe(0);
  });
});

describe("the earnings chart without a pointer", () => {
  const html = earnings();
  const bars = bar(html);

  it("is a named group, not an image, with one named button per month", () => {
    expect(html).toContain('role="group" aria-label="Money received per month"');
    expect(html).not.toContain('role="img"');
    expect(bars).toHaveLength(12);
  });

  it("names every bar with its period and value, zero months included", () => {
    const shown = history.months.slice(-12);
    shown.forEach((b, i) => {
      const period = new Date(b.start).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
      expect(bars[i].name).toContain(`${period}: `);
      expect(bars[i].name).toContain(b.cents === 0 ? "$0," : `$${(b.cents / 100).toLocaleString("en-US")}`);
      expect(bars[i].name).toMatch(/\d+ support payments?$/);
    });
    expect(shown.some((b) => b.cents === 0)).toBe(true);
    expect(bars[0].name).toBe("Jan 2026: $65, 13M AI tokens, 1 support payment");
    expect(bars[11].name).toBe("Dec 2026: $120, 24M AI tokens, 3 support payments");
  });

  it("is one Tab stop: a single bar is tabindex 0 and the rest are -1", () => {
    expect(tabStops(html)).toBe(1);
    expect(bars.filter((b) => b.tag.includes('tabindex="-1"'))).toHaveLength(11);
  });

  it("keeps the small labels at 4.5:1 or better on the night card", () => {
    expect(whiteOnNight(axisAlpha(html))).toBeGreaterThanOrEqual(4.5);
  });

  it("says so when there is nothing to show, and the bars are still all reachable", () => {
    const empty = earnings({ months: months(Array(24).fill(0)), days: days(Array(60).fill(0)) });
    expect(bar(empty)).toHaveLength(12);
    expect(bar(empty).every((b) => b.name.includes("$0, 0M AI tokens, 0 support payments"))).toBe(true);
    expect(tabStops(empty)).toBe(1);
    const message = empty.match(/<p id="([^"]+)"[^>]*text-white\/(\d+)[^>]*>No support in this range yet/)!;
    expect(message).not.toBeNull();
    expect(empty).toContain(`aria-describedby="${message[1]}"`);
    expect(whiteOnNight(Number(message[2]) / 100)).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each(["7d", "30d", "12m"] as const)("the visitors chart without a pointer, %s", (range) => {
  const { buckets, html } = visits(range);
  const bars = bar(html);

  it("is a named group with one named button per period", () => {
    expect(html).toContain(`role="group" aria-label="Visitors per ${range === "12m" ? "month" : "day"}"`);
    expect(html).not.toContain('role="img"');
    expect(bars).toHaveLength(buckets.length);
  });

  it("names every bar with its period and value, zero days included, first and last too", () => {
    expect(buckets.some((b) => b.visitors === 0)).toBe(true);
    buckets.forEach((b, i) => {
      const period = new Date(b.start).toLocaleDateString("en-US", {
        month: "short",
        ...(range === "12m" ? { year: "numeric" } : { day: "numeric" }),
        timeZone: "UTC",
      });
      expect(bars[i].name).toBe(
        `${period}: ${b.visitors} ${b.visitors === 1 ? "visitor" : "visitors"}, ${b.views} ${b.views === 1 ? "page view" : "page views"}, ${b.starts} started support`,
      );
    });
  });

  it("is one Tab stop: a single bar is tabindex 0 and the rest are -1", () => {
    expect(tabStops(html)).toBe(1);
    expect(bars.filter((b) => b.tag.includes('tabindex="-1"'))).toHaveLength(buckets.length - 1);
  });

  it("keeps the small labels at 4.5:1 or better on the night card", () => {
    expect(whiteOnNight(axisAlpha(html))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the visitors chart with nothing to show", () => {
  const { buckets, html } = visits("30d", () => 0);

  it("keeps every zero bar reachable and points the group at the empty message", () => {
    expect(bar(html)).toHaveLength(buckets.length);
    expect(tabStops(html)).toBe(1);
    const message = html.match(/<p id="([^"]+)"[^>]*text-white\/(\d+)[^>]*>No visits in this range yet/)!;
    expect(message).not.toBeNull();
    expect(html).toContain(`aria-describedby="${message[1]}"`);
    expect(whiteOnNight(Number(message[2]) / 100)).toBeGreaterThanOrEqual(4.5);
  });
});
