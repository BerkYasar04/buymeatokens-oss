import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { LegalFooter } from "@/components/legal-footer";
import { isAdmin } from "@/lib/access";
import { first } from "@/lib/format";
import { listIntegrations, readmeFilter } from "@/lib/readme-integration";
import { README_LABELS, README_STATUSES } from "@/lib/readme-status";
import { getCurrentUser } from "@/lib/session";
import { ReadmeScanForm } from "./scan-form";

export const metadata: Metadata = { title: "Admin · README integrations", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ReadmeAdminPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isAdmin(await getCurrentUser())) notFound();
  const params = await searchParams;
  const filter = readmeFilter(first(params.status));
  const requested = Number(first(params.page) ?? 1);
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, 1_000_000) : 1;
  const rows = await listIntegrations(filter, 51, (page - 1) * 50);
  const suffix = filter ? `status=${filter}&` : "";
  return (
    <div className="min-h-dvh">
      <AppHeader><Link href="/admin" className="text-sm font-semibold">Back to activity</Link></AppHeader>
      <main className="wrap max-w-5xl space-y-8 py-10 md:py-14">
        <div>
          <h1 className="display text-4xl sm:text-5xl">README integrations.</h1>
          <p className="mt-3 text-sm text-muted">Track links, badges and widgets in public GitHub READMEs. Copying a badge does not count as integration.</p>
        </div>
        <section className="card p-5 sm:p-7" aria-label="Check repositories"><ReadmeScanForm /></section>
        <div className="flex flex-wrap items-end gap-3">
          <form className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-semibold">Integration status
              <select name="status" defaultValue={filter ?? ""} className="input mt-2 block h-11">
                <option value="">All statuses</option><option value="outreach">Initial outreach eligible</option>
                {README_STATUSES.map((s) => <option key={s} value={s}>{README_LABELS[s]}</option>)}
              </select>
            </label>
            <button className="btn-line h-11 px-4 py-0 text-sm">Filter</button>
          </form>
          <a href={`/admin/readme/export?${suffix}`} className="btn-line h-11 px-4 py-0 text-sm">Export filtered CSV</a>
        </div>
        <p className="text-sm text-muted">Initial outreach includes only checked repositories that have never integrated. Failed, unchecked and previously integrated repositories are excluded.</p>
        <ul className="divide-y divide-line border-y border-line">
          {rows.slice(0, 50).map((r) => (
            <li key={r.repo} className="flex flex-col justify-between gap-4 py-5 sm:flex-row">
              <div className="min-w-0 space-y-2 text-sm">
                <a href={`https://github.com/${r.repo}`} className="break-all font-semibold text-iris hover:underline" target="_blank" rel="noreferrer">{r.repo}</a>
                <p className="font-semibold">{README_LABELS[r.status]}</p>
                {r.usernames.length > 0 && <p className="break-words text-muted">Last detected creators: {r.usernames.join(", ")}</p>}
                <p className="text-muted">{r.checkedAt === null ? "Not checked yet" : `Last checked: ${new Date(r.checkedAt).toISOString()}`}</p>
                {r.lastIntegratedAt !== null && <p className="text-muted">Last integrated: {new Date(r.lastIntegratedAt).toISOString()}</p>}
              </div>
              <div className="sm:max-w-xs"><ReadmeScanForm repo={r.repo} /></div>
            </li>
          ))}
        </ul>
        {rows.length === 0 && <p className="text-sm text-muted">No repositories match this filter.</p>}
        <nav className="flex justify-between gap-4 text-sm" aria-label="Repository pages">
          {page > 1 ? <Link href={`?${suffix}page=${page - 1}`}>Previous</Link> : <span />}
          {rows.length > 50 && <Link href={`?${suffix}page=${page + 1}`}>Next</Link>}
        </nav>
      </main>
      <LegalFooter />
    </div>
  );
}
