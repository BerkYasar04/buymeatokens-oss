import type { ReactNode } from "react";
import { SolidGlyph, type SolidGlyphName } from "./glyph";
import styles from "./payment-feedback.module.css";

export type ActionState = { error?: string; message?: string };

const TONES = {
  error: { icon: "alert", iconClass: "text-red-600", textClass: "text-red-700" },
  success: { icon: "check", iconClass: "text-iris", textClass: "text-ink" },
} as const satisfies Record<string, { icon: SolidGlyphName; iconClass: string; textClass: string }>;

/** An action inside a message, such as "Try again". */
export const MESSAGE_ACTION =
  "rounded-sm font-semibold text-ink underline decoration-ink/30 underline-offset-2 transition hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris";

/**
 * The site's one way to show an error or a result: a small filled icon and the text, with no box around it. Errors are
 * red, results iris. The icon stays on the first line when the text wraps.
 *
 * Where it goes, everywhere:
 * - Under a field, a row of fields or a form: 8px below it (className="mt-2"), as wide as the form, and the last child
 *   of a plain block that also holds that field, so the form's own spacing never changes the gap.
 * - A page's or card's outcome (after a redirect, say): the first thing in that page or card.
 *
 * Roles are set where it's used: form results take alert or status; a field's error takes none, since the field's
 * aria-describedby points at it; a line that changes while someone types lives inside an aria-live="polite" parent.
 */
export function Message({
  tone = "error",
  id,
  role,
  className = "",
  children,
}: {
  tone?: keyof typeof TONES;
  id?: string;
  role?: "alert" | "status";
  className?: string;
  children: ReactNode;
}) {
  const look = TONES[tone];
  return (
    <div
      id={id}
      role={role}
      aria-atomic={role ? true : undefined}
      className={`${styles.feedback} flex items-start gap-2 text-[13px] leading-5 ${look.textClass} ${className}`}
    >
      <SolidGlyph name={look.icon} className={`mt-0.5 size-4 shrink-0 ${look.iconClass}`} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A server action's answer under its form: the error, or what was saved. */
export function FormMessage({ state, id, className }: { state: ActionState; id?: string; className?: string }) {
  if (state.error) {
    return (
      <Message id={id} role="alert" className={className}>
        {state.error}
      </Message>
    );
  }
  if (state.message) {
    return (
      <Message tone="success" id={id} role="status" className={className}>
        {state.message}
      </Message>
    );
  }
  return null;
}
