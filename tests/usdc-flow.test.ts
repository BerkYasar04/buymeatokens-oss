import { describe, expect, it, vi } from "vitest";
import { forgetPending, getPending, payOrCheck, subscribePending } from "../src/app/[username]/usdc-flow";

const HASH = `0x${"ab".repeat(32)}`;
const PENDING = { ok: false, message: "We can't find this transaction on Base yet. Wait a minute and try again." };
const DONE = { ok: true, message: "Thank you!" };

let creators = 0;

/** One creator's wallet button. `mount()` is a fresh form for the same creator, as after switching payment tabs. */
function setup(check = vi.fn().mockResolvedValue(PENDING), send = vi.fn().mockResolvedValue(HASH)) {
  const key = `creator-${++creators}`;
  const press = () => payOrCheck(key, { send, check });
  const mount = () => {
    const view = { state: getPending(key) };
    subscribePending(() => (view.state = getPending(key)));
    return { view, press };
  };
  return { send, check, press, mount, hash: () => getPending(key).hash, forget: () => forgetPending(key) };
}

describe("USDC wallet flow", () => {
  it("keeps the hash while the transfer is pending, and checks it instead of sending again", async () => {
    const t = setup();
    expect((await t.press()).hash).toBe(HASH);
    expect(t.hash()).toBe(HASH);
    await t.press();
    await t.press();
    expect(t.send).toHaveBeenCalledTimes(1);
    expect(t.check.mock.calls).toEqual([[HASH], [HASH], [HASH]]);
  });

  it("checks the same hash again after a failed status call", async () => {
    const check = vi.fn().mockResolvedValueOnce({ ok: false, message: "We couldn't check the payment." }).mockResolvedValue(DONE);
    const t = setup(check);
    await t.press();
    expect(t.hash()).toBe(HASH);
    expect((await t.press()).ok).toBe(true);
    expect(t.send).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenLastCalledWith(HASH);
  });

  it("forgets the hash once the payment is counted, so a new payment sends again", async () => {
    const t = setup(vi.fn().mockResolvedValue(DONE));
    await t.press();
    expect(t.hash()).toBe("");
    await t.press();
    expect(t.send).toHaveBeenCalledTimes(2);
  });

  it("does not enter the pending state when the wallet prompt is rejected", async () => {
    const send = vi.fn().mockRejectedValue({ code: 4001, message: "User rejected" });
    const t = setup(undefined, send);
    const res = await t.press();
    expect(res).toEqual({ ok: false, message: "You cancelled the payment in your wallet." });
    expect(t.hash()).toBe("");
    expect(t.check).not.toHaveBeenCalled();
    await t.press();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("reports other wallet errors without keeping a hash", async () => {
    const t = setup(undefined, vi.fn().mockRejectedValue(new Error("chain not supported")));
    expect((await t.press()).message).toBe("Your wallet couldn't send it: chain not supported");
    expect(t.hash()).toBe("");
  });

  it("keeps one pending send when the form is remounted before the wallet answers", async () => {
    let answer!: (hash: string) => void;
    const send = vi.fn(() => new Promise<string>((resolve) => (answer = resolve)));
    const t = setup(undefined, send);
    const first = t.mount();
    const firstPress = first.press();
    expect(first.view.state.sending).not.toBeNull();

    // The payment tab is switched away and back: a second form, the same creator, before the wallet returned a hash.
    const second = t.mount();
    expect(second.view.state.sending).not.toBeNull();
    const secondPress = second.press();
    expect(send).toHaveBeenCalledTimes(1);

    answer(HASH);
    await Promise.all([firstPress, secondPress]);

    expect(send).toHaveBeenCalledTimes(1);
    expect(t.check.mock.calls).toEqual([[HASH], [HASH]]);
    for (const { view } of [first, second]) expect(view.state).toEqual({ sending: null, hash: HASH });
  });

  it("still checks the transfer when only the remounted form is left to see the hash", async () => {
    let answer!: (hash: string) => void;
    const t = setup(undefined, vi.fn(() => new Promise<string>((resolve) => (answer = resolve))));
    const starter = t.press();
    const remounted = t.mount();
    answer(HASH);
    await starter;
    expect(t.check).toHaveBeenCalledWith(HASH);
    expect(remounted.view.state).toEqual({ sending: null, hash: HASH });
    await remounted.press();
    expect(t.send).toHaveBeenCalledTimes(1);
  });

  it("clears the pending send for every form when the wallet rejects it", async () => {
    let refuse!: (error: unknown) => void;
    const send = vi
      .fn<() => Promise<string>>()
      .mockImplementationOnce(() => new Promise((_, reject) => (refuse = reject)))
      .mockResolvedValue(HASH);
    const t = setup(undefined, send);
    const first = t.mount();
    const firstPress = first.press();
    const second = t.mount();
    const secondPress = second.press();

    refuse({ code: 4001, message: "User rejected" });
    expect((await firstPress).message).toBe("You cancelled the payment in your wallet.");
    expect((await secondPress).ok).toBe(false);
    expect(t.check).not.toHaveBeenCalled();
    for (const { view } of [first, second]) expect(view.state).toEqual({ sending: null, hash: "" });

    await second.press();
    expect(send).toHaveBeenCalledTimes(2);
    expect(t.check).toHaveBeenCalledWith(HASH);
  });

  it("only lets a payment be started over once nothing is being sent", async () => {
    let answer!: (hash: string) => void;
    const t = setup(undefined, vi.fn(() => new Promise<string>((resolve) => (answer = resolve))));
    const pressed = t.press();
    t.forget();
    expect(getPending(`creator-${creators}`).sending).not.toBeNull();
    answer(HASH);
    await pressed;
    t.forget();
    expect(t.hash()).toBe("");
  });

  it.each(["sent", "still being sent"])("keeps a newer transfer that is %s when an older check succeeds late", async (state) => {
    const NEXT = `0x${"cd".repeat(32)}`;
    const answers: ((result: typeof DONE) => void)[] = [];
    const check = vi.fn(() => new Promise<typeof DONE>((resolve) => answers.push(resolve)));
    let answerNext!: (hash: string) => void;
    const send = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce(HASH)
      .mockImplementationOnce(() => new Promise((resolve) => (answerNext = resolve)));
    const t = setup(check, send);
    const first = t.press();
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    const late = t.press();
    await vi.waitFor(() => expect(answers).toHaveLength(2));

    answers[0](DONE);
    await first;
    const next = t.press();
    if (state === "sent") {
      answerNext(NEXT);
      await vi.waitFor(() => expect(answers).toHaveLength(3));
    }

    answers[1](DONE);
    await late;
    if (state === "sent") expect(t.hash()).toBe(NEXT);
    else {
      expect(getPending(`creator-${creators}`).sending).not.toBeNull();
      answerNext(NEXT);
      await vi.waitFor(() => expect(answers).toHaveLength(3));
      expect(t.hash()).toBe(NEXT);
    }

    answers[2](DONE);
    await next;
    expect(t.hash()).toBe("");
  });
});
