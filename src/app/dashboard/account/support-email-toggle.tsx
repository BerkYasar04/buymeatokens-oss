"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Message } from "@/components/form-message";
import { setSupportEmailsAction } from "./actions";

/** The switch for "Email me when someone supports me". Saves at once; the switch moves before the server answers. */
export function SupportEmailToggle({ on }: { on: boolean }) {
  const [shown, setShown] = useOptimistic(on);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    // The switch sits at the end of its row; a failure wraps under the whole row (the row is flex-wrap).
    <>
      <button
        type="button"
        role="switch"
        aria-checked={shown}
        aria-label="Email me when someone supports me"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setFailed(false);
            setShown(!shown);
            const result = await setSupportEmailsAction(!shown);
            if (!result.ok) setFailed(true);
          })
        }
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris disabled:cursor-wait ${
          shown ? "bg-iris" : "bg-line"
        }`}
      >
        <span
          aria-hidden
          className={`inline-block size-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out ${
            shown ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
      {failed && <Message role="alert" className="basis-full">Not saved. Try again.</Message>}
    </>
  );
}
