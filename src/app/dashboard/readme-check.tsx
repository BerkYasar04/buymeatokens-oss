"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { checkMyReadmeAction } from "./readme-actions";

export function ReadmeCheck() {
  const [state, action, pending] = useActionState(checkMyReadmeAction, {});
  return (
    <form action={action} className="mt-3 space-y-3">
      <button className="btn-line h-11 px-4 py-0 text-sm disabled:opacity-50" disabled={pending}>
        {pending ? "Checking…" : "Check my README"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
