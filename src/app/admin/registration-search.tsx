import Link from "next/link";
import {
  MISSING_STEPS,
  REGISTRATION_QUERY_MAX,
  type MissingStep,
  type RegistrationFilters,
  type RegistrationSort,
} from "@/lib/creator-activity";

const SELECT = "field h-11 py-0";
const MISSING: Record<MissingStep, string> = {
  page: "No page yet",
  project: "No project",
  payment: "No payment method",
  readme: "README badge not found",
};
const SORT: Record<RegistrationSort, string> = { newest: "Newest first", oldest: "Oldest first", copies: "Most badge copies" };

/** The list with these filters, scrolled to the list itself: the totals and the alerts are above it. */
export function registrationsHref(filters: RegistrationFilters, page = 1): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.missing) params.set("missing", filters.missing);
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  if (page > 1) params.set("page", String(page));
  return `/admin${params.size ? `?${params}` : ""}#registrations`;
}

/** Search, filter and sort for the registrations. A plain GET form, like the project directory's. */
export function RegistrationSearch({ filters, missing }: { filters: RegistrationFilters; missing: Record<MissingStep, number> }) {
  return (
    // Clear is a link within the page, which keeps the form as it is. A new key starts it again with the new values.
    <form key={registrationsHref(filters)} action="/admin#registrations" role="search" className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
      <input
        type="search"
        name="q"
        defaultValue={filters.q}
        maxLength={REGISTRATION_QUERY_MAX}
        placeholder="Name, GitHub login or page address"
        aria-label="Search registrations"
        // An address with an email in it would sit in the browser history and in request logs.
        pattern="@?[^@]*"
        title="Emails aren't searched. Use the name, GitHub login or page address."
        className="field h-11 py-0 sm:col-span-2 lg:col-span-1"
      />
      <select name="missing" defaultValue={filters.missing} aria-label="Show" className={SELECT}>
        <option value="">Everyone</option>
        {MISSING_STEPS.map((step) => (
          <option key={step} value={step}>
            {MISSING[step]} ({missing[step].toLocaleString("en-US")})
          </option>
        ))}
      </select>
      <select name="sort" defaultValue={filters.sort} aria-label="Sort by" className={SELECT}>
        {Object.entries(SORT).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      <div className="flex items-center gap-4 sm:col-span-2 lg:col-span-1">
        <button type="submit" className="btn-dark h-11 flex-1 py-0">Search</button>
        {(filters.q || filters.missing || filters.sort !== "newest") && (
          <Link href="/admin#registrations" className="link-arrow">Clear</Link>
        )}
      </div>
    </form>
  );
}
