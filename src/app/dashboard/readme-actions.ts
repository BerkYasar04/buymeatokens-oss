"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/form-message";
import { integrationRepo, scanReadmes, trackRepositories } from "@/lib/readme-integration";
import { requireCreator } from "@/lib/session";

export async function checkMyReadmeAction(): Promise<ActionState> {
  const user = await requireCreator();
  const repo = user.projectUrl ? integrationRepo(user.projectUrl) : null;
  if (!repo) return { error: "Add a public GitHub project in page settings first." };
  await trackRepositories([repo]);
  const result = await scanReadmes(repo);
  revalidatePath("/dashboard");
  revalidatePath(`/${user.username}`);
  return { message: result.deferred ? "Your repository is queued. Try again after a minute or when GitHub’s rate limit resets."
    : result.checked ? "README checked. The latest result is shown above." : "The last check is still recent. You can recheck after five minutes." };
}
