import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireSiteOwner } from "@/lib/siteAuth";

export async function POST(req: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const { leadId, status } = await req.json();
  if (!leadId || !status) return NextResponse.json({ error: "Missing fields" }, { status: 400 });

  const { data: lead } = await supabase.from("leads").select("site_id").eq("id", leadId).single();
  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  const owner = await requireSiteOwner(lead.site_id);
  if (!owner.ok) return owner.response;

  await supabase.from("leads").update({ status }).eq("id", leadId);
  return NextResponse.json({ ok: true });
}
