import type { RepoSuggestion } from "./github";

export type RepoSearchResult = { repos: RepoSuggestion[]; error?: string };
/** The project picker adds "Try again or paste a link." with Try again as a button. */
export const PROJECT_REPOS_ERROR = "We couldn't load your repos.";
