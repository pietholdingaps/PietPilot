import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { getPreview } from "@/lib/previews";

type Ctx = { params: Promise<{ token: string }> };

// Details used to pre-fill onboarding after "Make it mine"
export async function GET(_req: NextRequest, { params }: Ctx) {
  const preview = await getPreview((await params).token);
  if (!preview) return NextResponse.json({ error: "Preview not found" }, { status: 404 });
  const p = preview.prospects;
  return NextResponse.json({
    businessName: p.business_name,
    trade: p.trade,
    area: p.area,
    phone: p.phone || "",
    services: preview.services,
    template: preview.template,
  });
}

// Count a view (called from the browser, so email link scanners mostly don't count)
export async function POST(_req: NextRequest, { params }: Ctx) {
  const preview = await getPreview((await params).token);
  if (!preview) return NextResponse.json({ error: "Preview not found" }, { status: 404 });
  await createSupabaseAdmin()
    .from("previews")
    .update({
      view_count: preview.view_count + 1,
      ...(preview.view_count === 0 ? { first_viewed_at: new Date().toISOString() } : {}),
    })
    .eq("id", preview.id);
  return NextResponse.json({ ok: true });
}

// "Remove this page": delete the drafts and never contact the business again
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const preview = await getPreview((await params).token);
  if (!preview) return NextResponse.json({ ok: true });
  const admin = createSupabaseAdmin();
  const { error: optOutError } = await admin.from("prospects").update({ status: "opted_out" }).eq("id", preview.prospect_id);
  const { error } = await admin.from("previews").delete().eq("prospect_id", preview.prospect_id);
  if (optOutError || error) return NextResponse.json({ error: "Could not remove the page" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
