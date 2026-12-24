import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/[username]/actions", () => ({ confirmUsdcPayment: vi.fn(), startCheckout: vi.fn(), startPaypal: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { SupportForm } from "../src/app/[username]/support-form";

const USDC = `0x${"ab".repeat(20)}`;
const base = { username: "demo", displayName: "Demo", avatarUrl: null, disabledReason: null };
const render = (cardEnabled: boolean, paypalEnabled: boolean, usdcAddress: string | null) =>
  renderToStaticMarkup(<SupportForm {...base} cardEnabled={cardEnabled} paypalEnabled={paypalEnabled} usdcAddress={usdcAddress} />);
const radios = (html: string) => html.match(/<input type="radio"[^>]*>/g) ?? [];

// Native radios give one Tab stop, arrow-key movement and selection; there is no DOM library here to press keys in.
describe("payment method selector", () => {
  it.each([
    [true, true, null, ["card", "paypal"]],
    [true, false, USDC, ["card", "usdc"]],
    [false, true, USDC, ["paypal", "usdc"]],
    [true, true, USDC, ["card", "paypal", "usdc"]],
  ])("is one native radio group with the first method picked (%s, %s, %s)", (card, paypal, usdc, methods) => {
    const html = render(card, paypal, usdc);
    const inputs = radios(html);

    expect(html).toContain('role="radiogroup" aria-label="Payment method"');
    expect(inputs.map((i) => i.match(/value="([a-z]+)"/)?.[1])).toEqual(methods);
    expect(new Set(inputs.map((i) => i.match(/name="([^"]+)"/)?.[1])).size).toBe(1);
    expect(inputs.filter((i) => i.includes('checked=""'))).toEqual([inputs[0]]);
    // Never part of the page editor's settings form, and no half-implemented tab roles left.
    expect(inputs.every((i) => i.includes('form="payment-method-unsubmitted"'))).toBe(true);
    expect(html).not.toMatch(/role="tab(list)?"|tabindex/);
  });

  it("shows no selector for a single method", () => {
    const html = render(true, false, null);
    expect(radios(html)).toEqual([]);
    expect(html).not.toContain("radiogroup");
  });
});
