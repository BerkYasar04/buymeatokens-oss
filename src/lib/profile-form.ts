// Reading the page details a form sends, the same way in the browser (the page editor checks a part before it's
// put away) and on the server (the save). Pure: no database, no session.

import {
  normalizeProjectUrl,
  parseGoalPeriod,
  parseGoalUnits,
  parseThankYou,
  parseTokenUse,
  resolveProjectName,
  validateBio,
} from "./profile";
import { SOCIAL_NETWORKS, socialsFromForm } from "./socials";
import type { ProfileUpdate } from "./users";

export const DISPLAY_NAME_MAX_LENGTH = 60;

/**
 * The details in `formData`, each read only when the form has its field, so a form for one part never touches the
 * others. Returns the first problem instead when something can't be saved as sent.
 */
export function parseProfileForm(formData: FormData): { update: ProfileUpdate } | { error: string } {
  const update: ProfileUpdate = {};

  if (formData.has("displayName")) {
    const displayName = String(formData.get("displayName") ?? "").trim().slice(0, DISPLAY_NAME_MAX_LENGTH);
    if (!displayName) return { error: "Display name can't be empty." };
    update.displayName = displayName;
  }
  if (formData.has("bio")) {
    const bioInput = String(formData.get("bio") ?? "");
    const invalidBio = validateBio(bioInput);
    if (invalidBio) return { error: invalidBio };
    update.bio = bioInput.trim();
  }
  if (formData.has("projectUrl")) {
    const link = normalizeProjectUrl(String(formData.get("projectUrl") ?? ""));
    if ("error" in link) return { error: link.error };
    const project = link.url ? resolveProjectName(String(formData.get("projectName") ?? ""), link.url) : { name: null };
    if ("error" in project) return { error: project.error };
    update.projectUrl = link.url;
    update.projectName = project.name;
  }
  if (formData.has("tokenUse")) {
    const tokenUse = parseTokenUse(formData.get("tokenUse"));
    if ("error" in tokenUse) return { error: tokenUse.error };
    update.tokenUse = tokenUse.text;
  }
  if (formData.has("thankYou")) {
    const note = parseThankYou(formData.get("thankYou"));
    if ("error" in note) return { error: note.error };
    update.thankYou = note.text;
  }
  if (formData.has("goal")) {
    const goal = parseGoalUnits(formData.get("goal"));
    if ("error" in goal) return { error: goal.error };
    update.goalUnits = goal.units;
    const period = parseGoalPeriod(formData.get("goalPeriod"));
    if ("error" in period) return { error: period.error };
    update.goalPeriod = period.period;
  }
  if (SOCIAL_NETWORKS.some((n) => formData.has(`social_${n.key}`))) {
    const parsed = socialsFromForm(formData);
    if ("error" in parsed) return { error: parsed.error };
    update.socials = parsed.socials;
  }
  return { update };
}
