"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CONSENT_FIELDS, PRIVACY_CONSENT_FIELD } from "@/lib/consent";
import { legalCopy, templateParts } from "@/lib/legal/copy";
import type { LegalDocumentKind } from "@/lib/legal/documents";
import { SolidGlyph } from "./glyph";
import { LegalReviewDialog } from "./legal-review-dialog";

export type ConsentDocuments = Record<LegalDocumentKind, ReactNode>;

const HREF: Record<string, string> = { terms: "/terms", privacy: "/privacy" };
const LABEL: Record<string, "termsOfService" | "privacyPolicy"> = { terms: "termsOfService", privacy: "privacyPolicy" };

function Box({ name, checked, onChange, autoFocus, children }: {
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  autoFocus?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed transition ${
        checked ? "border-iris/50 bg-lilac-soft text-ink" : "border-line bg-white text-ink/80 hover:border-ink/25"
      }`}
    >
      <input
        type="checkbox"
        name={name}
        required
        checked={checked}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-iris"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/**
 * New claims review each document in a modal and confirm their age. Existing creators renew their combined
 * Terms/Privacy and age confirmations with two unticked boxes.
 */
export function ConsentFields({ onChange, autoFocus = false, documents }: {
  onChange?: (ready: boolean) => void;
  autoFocus?: boolean;
  documents?: ConsentDocuments;
}) {
  const copy = legalCopy();
  const [terms, setTerms] = useState(false);
  const [age, setAge] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [reviewing, setReviewing] = useState<LegalDocumentKind | null>(null);
  useEffect(() => onChange?.(terms && age && (!documents || privacy)), [terms, age, privacy, documents, onChange]);

  return (
    <fieldset className="space-y-2.5">
      <legend className="sr-only">Terms and age confirmation</legend>
      {documents ? (
        <>
          <input type="hidden" name={CONSENT_FIELDS.terms} value={terms ? "on" : ""} />
          <input type="hidden" name={PRIVACY_CONSENT_FIELD} value={privacy ? "on" : ""} />
          {(["terms", "privacy"] as const).map((kind) => {
            const accepted = kind === "terms" ? terms : privacy;
            return (
              <button key={kind} type="button" onClick={() => setReviewing(kind)} aria-haspopup="dialog" className={`flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition ${accepted ? "border-iris/50 bg-lilac-soft" : "border-line hover:border-ink/25"}`}>
                <span className="font-semibold">{copy.links[LABEL[kind]]}</span>
                <span className="flex shrink-0 items-center gap-2 text-muted">
                  {accepted ? <>Accepted <SolidGlyph name="check" className="size-4 text-iris" /></> : <>Read and accept <SolidGlyph name="arrow-up-right" /></>}
                </span>
              </button>
            );
          })}
          {reviewing && <LegalReviewDialog title={copy.links[LABEL[reviewing]]} onClose={() => setReviewing(null)} onAccept={() => {
            if (reviewing === "terms") setTerms(true);
            else setPrivacy(true);
            setReviewing(null);
          }}>{documents[reviewing]}</LegalReviewDialog>}
        </>
      ) : <Box name={CONSENT_FIELDS.terms} checked={terms} onChange={setTerms} autoFocus={autoFocus}>
        {templateParts(copy.consentTerms).map((part, i) =>
          "text" in part ? (
            part.text
          ) : (
            <a
              key={i}
              href={HREF[part.link]}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-ink underline underline-offset-2 hover:text-iris"
            >
              {copy.links[LABEL[part.link]]}
            </a>
          ),
        )}
      </Box>}
      <Box name={CONSENT_FIELDS.age} checked={age} onChange={setAge}>
        {copy.consentAge}
      </Box>
      {documents && <p className="text-sm leading-relaxed text-muted">
        {templateParts(copy.consentTerms).map((part) => "text" in part ? part.text : copy.links[LABEL[part.link]])}
      </p>}
    </fieldset>
  );
}
