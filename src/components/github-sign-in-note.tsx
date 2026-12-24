/** What "Continue with GitHub" reads (scope user:email). Shown under every sign-in button so the screens can't drift. */
export function GithubSignInNote({ className = "" }: { className?: string }) {
  return (
    <p className={`text-sm leading-relaxed text-muted ${className}`}>
      We read your public GitHub profile and your verified primary email. We use the email for account messages, such
      as your welcome email and a note when someone supports you.
    </p>
  );
}
