"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/form-message";
import { isAdmin } from "@/lib/access";
import { getCurrentUser } from "@/lib/session";
import { integrationRepo, parseRepositories, scanReadmes, trackCreatorRepositories, trackRepositories } from "@/lib/readme-integration";

export async function scanReadmesAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!isAdmin(await getCurrentUser())) notFound();
  const input = String(form.get("repositories") ?? "");
  if (input.length > 20_000) return { error: "Enter at most 100 repository URLs." };
  const repoInput = String(form.get("repo") ?? "");
  const repo = repoInput ? integrationRepo(repoInput) : undefined;
  if (repoInput && !repo) return { error: "Choose a valid GitHub repository." };
  let added = 0;
  if (input.trim()) {
    let repos: string[];
    try { repos = parseRepositories(input); } catch (error) { return { error: (error as Error).message }; }
    await trackRepositories(repos);
    added = repos.length;
  }
  await trackCreatorRepositories();
  const result = await scanReadmes(repo ?? undefined);
  revalidatePath("/admin/readme");
  revalidatePath("/[username]", "page");
  return { message: `${added ? `${added} repositories queued. ` : ""}${result.checked} checked. ${result.deferred
    ? "Remaining checks are queued. Wait at least a minute, or until GitHub’s rate limit resets, before retrying."
    : "Checks run in batches of five. Rechecks wait five minutes; scheduled checks run daily."}` };
}
