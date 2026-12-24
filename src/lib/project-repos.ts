import { isSeededDemoCreator, sampleDemoEnabled } from "./demo-seed";
import { searchProjectRepos, type RepoSuggestion } from "./github";
import type { RepoSearchResult } from "./repo-search";
import type { User } from "./users";

const SAMPLE_REPOS: RepoSuggestion[] = [
  {
    name: "docsmith",
    url: "https://github.com/bmt-local-demo/docsmith",
    description: "Turn source code into readable project documentation.",
    stars: 128,
  },
  {
    name: "tiny-lint",
    url: "https://github.com/bmt-local-demo/tiny-lint",
    description: "A zero-config linter for small TypeScript projects.",
    stars: 42,
  },
  {
    name: "token-counter",
    url: "https://github.com/bmt-local-demo/token-counter",
    description: "Estimate token usage before sending a prompt.",
    stars: 7,
  },
];

type RepoOwner = Pick<User, "id" | "authId" | "login">;

function usesSampleRepos(user: RepoOwner): boolean {
  return isSeededDemoCreator(user) && sampleDemoEnabled();
}

export function canSearchProjectRepos(user: RepoOwner): boolean {
  return Boolean(user.login && user.authId.startsWith("github:")) || usesSampleRepos(user);
}

export async function projectReposFor(user: RepoOwner, query = ""): Promise<RepoSearchResult> {
  if (usesSampleRepos(user)) {
    const words = query.toLowerCase().match(/[a-z\d_.-]+/g) ?? [];
    return { repos: SAMPLE_REPOS.filter(({ name }) => words.every((word) => name.includes(word))) };
  }
  if (user.login && user.authId.startsWith("github:")) return searchProjectRepos(user.login, query);
  return { repos: [] };
}
