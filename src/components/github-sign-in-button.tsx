import { ArrowUpRight, GitHubIcon } from "./icons";

/** The GitHub sign-in button of the entry screens (/apply, /login), so its size and narrow-screen inset can't drift. */
export function GithubSignInButton({
  href,
  label = "Continue with GitHub",
  className = "w-full justify-between",
}: {
  href: string;
  label?: string;
  className?: string;
}) {
  return (
    <a href={href} className={`btn-dark py-4 pl-6 pr-5 max-[360px]:gap-2 max-[360px]:px-3 ${className}`}>
      <span className="inline-flex items-center gap-3 max-[360px]:gap-2">
        <GitHubIcon />
        {label}
      </span>
      <ArrowUpRight />
    </a>
  );
}
