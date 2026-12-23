import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Editing the custom amount must not reset the USDC form: a pasted transaction hash lives in UsdcPay's state, so
// the amount going invalid may block new transfers but may not unmount UsdcPay. There is no DOM library here, so
// this checks what decides that: SupportForm renders UsdcPay at the same place in the tree for every amount, and
// UsdcPay blocks only new transfers when it is told the amount is invalid.

const h = vi.hoisted(() => ({ custom: "", direct: false, calls: 0 }));

vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    // direct: call SupportForm as a plain function, outside a render, so its element tree can be walked.
    useId: () => (h.direct ? "amount-error" : real.useId()),
    // SupportForm's second state is the custom amount field.
    useState: (init: unknown) => {
      const i = h.calls++;
      const state = h.direct
        ? [typeof init === "function" ? (init as () => unknown)() : init, () => {}]
        : (real.useState as (v: unknown) => unknown[])(init);
      return i === 1 ? [h.custom, state[1]] : state;
    },
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../src/app/[username]/actions", () => ({
  confirmUsdcPayment: vi.fn(),
  startCheckout: vi.fn(),
  startPaypal: vi.fn(),
}));

import { SUPPORT_BUNDLES, supportCents } from "../src/lib/pricing";
import { SupportForm } from "../src/app/[username]/support-form";
import { UsdcPay } from "../src/app/[username]/usdc-pay";

const formProps = {
  username: "demo-wallet",
  displayName: "Demo Wallet",
  avatarUrl: null,
  cardEnabled: false,
  paypalEnabled: false,
  usdcAddress: `0x${"ab".repeat(20)}`,
  disabledReason: null,
};
const payProps = {
  username: "demo-wallet",
  firstName: "Demo",
  address: formProps.usdcAddress,
  name: "",
  message: "",
};

/** Where UsdcPay sits in the tree, as the chain of child positions and keys React matches on. */
function findUsdcPay(node: ReactNode, path: string[] = []): { path: string[]; props: Record<string, unknown> } | null {
  if (Array.isArray(node)) {
    for (const [i, child] of node.entries()) {
      const found = findUsdcPay(child, [...path, String(i)]);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  const here = [...path, `${typeof node.type === "string" ? node.type : "component"}:${node.key ?? ""}`];
  if (node.type === UsdcPay) return { path: here, props: node.props as Record<string, unknown> };
  return findUsdcPay(node.props.children, here);
}

function usdcPayFor(custom: string) {
  h.custom = custom;
  h.direct = true;
  h.calls = 0;
  try {
    return findUsdcPay(SupportForm(formProps));
  } finally {
    h.direct = false;
  }
}

function walletButton(html: string) {
  const [, attrs = "", text = ""] = /<button([^>]*)>(Pay[^<]*)/.exec(html) ?? [];
  return { disabled: /\bdisabled\b/.test(attrs), text: text.trim() };
}

beforeEach(() => {
  h.custom = "";
  h.direct = false;
  h.calls = 0;
});

describe("SupportForm on the USDC tab", () => {
  it("keeps UsdcPay at the same place in the tree while the amount goes 5, 1.5, 5", () => {
    const valid = usdcPayFor("5");
    const invalid = usdcPayFor("1.5");
    const back = usdcPayFor("5");

    expect(valid).not.toBeNull();
    expect(invalid?.path).toEqual(valid?.path);
    expect(back?.path).toEqual(valid?.path);
    expect(valid?.props.amountCents).toBe(supportCents(5));
    expect(invalid?.props.amountCents).toBeNull();
    expect(back?.props.amountCents).toBe(supportCents(5));
  });

  it("blocks UsdcPay for every kind of invalid amount and for the presets", () => {
    for (const custom of ["1.5", "0", "abc", "5M", "-5", "99999999999999999999"]) {
      expect(usdcPayFor(custom)?.props.amountCents, custom).toBeNull();
    }
    expect(usdcPayFor("")?.props.amountCents).toBe(supportCents(SUPPORT_BUNDLES[0]));
  });

  it("shows the error, a disabled wallet button and the hash form at an invalid amount", () => {
    h.custom = "1.5";
    const html = renderToStaticMarkup(<SupportForm {...formProps} />);

    expect(html).toContain("Enter whole dollars");
    expect(walletButton(html).disabled).toBe(true);
    expect(html).toContain('id="tx"');
    expect(html).not.toContain("send exactly");
  });
});

describe("UsdcPay", () => {
  it("offers a new transfer at a valid amount", () => {
    const html = renderToStaticMarkup(<UsdcPay {...payProps} amountCents={supportCents(5)} />);

    expect(walletButton(html)).toEqual({ disabled: false, text: "Pay 5 USDC with wallet" });
    expect(html).toContain("send exactly");
    expect(html).toContain(payProps.address);
    expect(html).toContain('id="tx"');
  });

  it("blocks only new transfers when the amount is null", () => {
    const html = renderToStaticMarkup(<UsdcPay {...payProps} amountCents={null} />);

    expect(walletButton(html)).toEqual({ disabled: true, text: "Pay with wallet" });
    expect(html).not.toMatch(/\d+ USDC/);
    expect(html).not.toContain("send exactly");
    expect(html).not.toContain(payProps.address);
    // An existing transfer can still be confirmed.
    expect(html).toContain("Sent it manually?");
    expect(html).toContain('id="tx"');
    expect(html).toContain("Confirm");
  });
});
