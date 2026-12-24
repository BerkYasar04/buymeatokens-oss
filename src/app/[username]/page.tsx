import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { CreatorPageBody } from "@/components/creator-page";
import { CreatorPageCta } from "@/components/creator-page-cta";
import { Message } from "@/components/form-message";
import { LegalFooter } from "@/components/legal-footer";
import { LogoMark } from "@/components/logo";
import { loadCreatorPage } from "@/lib/creator-page-data";
import { first } from "@/lib/format";
import { redirectOldHandle } from "@/lib/handle-redirect";
import { getCurrentUser } from "@/lib/session";
import { getUserByUsername } from "@/lib/users";
import { VisitBeacon } from "./visit-beacon";

type Props = {
  params: Promise<{ username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const ERRORS: Record<string, string> = {
  checkout: "We couldn't open checkout. Please try again in a moment.",
  setup: "This creator hasn't finished setting up payments yet.",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const creator = await getUserByUsername((await params).username);
  if (!creator?.username) return { title: "Not found" };
  const title = `Buy ${creator.displayName || creator.username} some AI tokens`;
  const description =
    creator.bio ||
    (creator.projectName ? `${creator.displayName || creator.username} is building ${creator.projectName}. ` : "") +
      `Support ${creator.displayName || creator.username} by buying them AI tokens.`;
  return {
    title,
    description,
    // The preview image is the creator's own card (./opengraph-image.tsx and ./twitter-image.tsx), added by Next.
    openGraph: { title, description, type: "profile", siteName: "buymeatokens" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function CreatorPage({ params, searchParams }: Props) {
  const requested = (await params).username;
  const creator = await getUserByUsername(requested);
  if (!creator?.username) notFound();
  const query = await searchParams;
  redirectOldHandle(requested, creator.username, "", query);

  const [page, viewer] = await Promise.all([loadCreatorPage(creator), getCurrentUser().catch(() => null)]);
  const mode = creator.stripeMode ?? "live";
  const error = ERRORS[first(query.error) ?? ""];
  const paypalThanks = first(query.paid) === "paypal";

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader>
        <CreatorPageCta viewer={viewer} creatorId={creator.id} />
      </AppHeader>

      <main className="wrap flex-1 pb-24">
        {creator.stripeKeyEnc && mode === "test" && (
          <p className="mt-6 rounded-xl border border-iris/25 bg-lilac-soft px-4 py-3 text-sm text-ink">
            <span className="font-semibold">Test mode:</span> no real money moves. Pay with card{" "}
            <span className="font-mono">4242 4242 4242 4242</span>, any future date and any CVC.
          </p>
        )}
        {paypalThanks && (
          <Message tone="success" role="status" className="mt-6">
            Thank you for the fuel! Your PayPal payment shows up here as soon as PayPal confirms it, usually within a
            minute.
          </Message>
        )}
        {error && (
          <Message role="alert" className="mt-6">
            {error}
          </Message>
        )}

        {/* The creator sees like and reply buttons on supporters' messages. */}
        <CreatorPageBody page={page} owner={viewer?.id === creator.id} />
        <VisitBeacon username={creator.username} skip={viewer?.id === creator.id} />
      </main>

      <LegalFooter
        lead={
          <>
            <Link href="/" className="inline-flex items-center gap-2 font-medium text-ink">
              <LogoMark className="size-5" /> Powered by buymeatokens
            </Link>
            <span>0% platform fee</span>
          </>
        }
      />
    </div>
  );
}
