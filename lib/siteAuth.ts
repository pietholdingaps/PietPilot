import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServer, createSupabaseAdmin } from "@/lib/supabase/server";

// Tenant isolation: every API route that reads or changes a customer's data
// must call one of these first, so a customer can never reach another customer's site.

type Fail = { ok: false; response: NextResponse };

export async function requireUser(): Promise<{ ok: true; user: User } | Fail> {
  try {
    const supabase = await createSupabaseServer();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) return { ok: true, user };
  } catch (e) {
    console.error("requireUser: auth lookup failed", e);
  }
  return { ok: false, response: NextResponse.json({ error: "Not signed in" }, { status: 401 }) };
}

export function isOwner(
  site: { user_id?: string | null; owner_email?: string | null },
  user: User
): boolean {
  if (site.user_id) return site.user_id === user.id;
  // Older sites without user_id: fall back to the account email
  return !!site.owner_email && !!user.email && site.owner_email.toLowerCase() === user.email.toLowerCase();
}

export async function requireSiteOwner(siteId: string | null | undefined): Promise<{ ok: true; user: User } | Fail> {
  if (!siteId) {
    return { ok: false, response: NextResponse.json({ error: "Missing site" }, { status: 400 }) };
  }
  const auth = await requireUser();
  if (!auth.ok) return auth;

  const { data: site } = await createSupabaseAdmin()
    .from("onboarding_submissions")
    .select("user_id, owner_email")
    .eq("id", siteId)
    .single();

  if (!site || !isOwner(site, auth.user)) {
    return { ok: false, response: NextResponse.json({ error: "Not allowed" }, { status: 403 }) };
  }
  return auth;
}
