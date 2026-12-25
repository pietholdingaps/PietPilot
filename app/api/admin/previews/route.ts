import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { createPreview, Prospect } from "@/lib/previews";

export const maxDuration = 60;

function unauthorized(req: NextRequest) {
  const expected = process.env.ADMIN_PASSWORD;
  if (expected && req.headers.get("x-admin-key") === expected) return null;
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export async function GET(req: NextRequest) {
  const denied = unauthorized(req);
  if (denied) return denied;
  const { data, error } = await createSupabaseAdmin()
    .from("previews")
    .select("token, view_count, claimed_at, created_at, expires_at, prospects(business_name, trade, area, status)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ previews: data });
}

export async function POST(req: NextRequest) {
  const denied = unauthorized(req);
  if (denied) return denied;
  const body = await req.json();
  const text = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const businessName = text(body.businessName), trade = text(body.trade), area = text(body.area);
  const phone = text(body.phone);
  if (!businessName || !trade || !area || !phone) {
    return NextResponse.json({ error: "Business name, trade, area and phone are required." }, { status: 400 });
  }
  const services = text(body.services, 1000).split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).slice(0, 10);

  const admin = createSupabaseAdmin();
  const { data: prospect, error } = await admin
    .from("prospects")
    .insert({ business_name: businessName, trade, area, phone, email: text(body.email) || null })
    .select("*")
    .single();
  if (error || !prospect) return NextResponse.json({ error: error?.message || "Could not save" }, { status: 500 });

  try {
    const token = await createPreview(prospect as Prospect, { services, template: text(body.template) });
    return NextResponse.json({ token });
  } catch (e) {
    await admin.from("prospects").delete().eq("id", prospect.id);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not build preview" }, { status: 500 });
  }
}
