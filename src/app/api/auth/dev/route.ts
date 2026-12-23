import { NextResponse, type NextRequest } from "next/server";
import { homePathFor } from "@/lib/access";
import { claimGuestApplication } from "@/lib/applications";
import { appUrl, devLoginEnabled } from "@/lib/config";
import {
  DEMO_DASHBOARD_LOGIN,
  DEMO_SETUP_LOGIN,
  sampleDemoEnabled,
  seedCreatorId,
  seedDemoData,
} from "@/lib/demo-seed";
import { sessionCookie } from "@/lib/session";
import { getUserById, upsertAuthUser, type User } from "@/lib/users";

function signIn(user: User) {
  const res = NextResponse.redirect(`${appUrl()}${homePathFor(user)}`, 303);
  const cookie = sessionCookie(user.id);
  res.cookies.set(cookie.name, cookie.value, cookie.options);
  return res;
}

/** Development-only login. Returns 404 in production or when DEV_LOGIN is off. */
export async function POST(req: NextRequest) {
  if (!devLoginEnabled()) return new NextResponse("Not found", { status: 404 });

  const form = await req.formData();
  const sample = form.get("sample");
  if (sample !== null) {
    if (!sampleDemoEnabled()) return new NextResponse("Not found", { status: 404 });
    if (sample !== DEMO_DASHBOARD_LOGIN && sample !== DEMO_SETUP_LOGIN) {
      return new NextResponse("Unknown sample account", { status: 400 });
    }

    await seedDemoData(Date.now(), sample);
    const user = await getUserById(seedCreatorId(sample));
    if (!user || user.authId !== `dev:${sample}`) {
      return NextResponse.redirect(`${appUrl()}/login?error=sample_name_taken`, 303);
    }
    return signIn(user);
  }

  const name =
    String(form.get("name") ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 30) || "demo";

  const user = await upsertAuthUser({
    authId: `dev:${name}`,
    login: name,
    email: `${name}@example.dev`,
    name,
    avatarUrl: null,
  });

  const claimed = await claimGuestApplication(user);
  return signIn(claimed === "approved" ? { ...user, accessStatus: "approved" } : user);
}
