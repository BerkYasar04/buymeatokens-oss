"use server";

import { revalidatePath } from "next/cache";
import { AVATAR_MAX_BYTES, saveAvatar } from "@/lib/avatars";
import { assertConsent } from "@/lib/consent";
import { requireCreator } from "@/lib/session";

/** The page editor's photo upload: a photo the browser has already squared and shrunk. */
export async function uploadAvatarAction(formData: FormData): Promise<{ url: string } | { error: string }> {
  const user = await requireCreator();
  assertConsent(user);
  const file = formData.get("avatar");
  if (!(file instanceof File)) return { error: "Choose a photo first." };
  if (file.size > AVATAR_MAX_BYTES) return { error: "That photo is too big. Try a smaller one." };
  const saved = await saveAvatar(user.id, new Uint8Array(await file.arrayBuffer()));
  if ("url" in saved) {
    // The photo shows on the page, the dashboard, the directory and the leaderboard.
    revalidatePath("/dashboard", "layout");
    revalidatePath(`/${user.username}`);
    revalidatePath("/directory");
    revalidatePath("/leaderboard", "layout");
  }
  return saved;
}
