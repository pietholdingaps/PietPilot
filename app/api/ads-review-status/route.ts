import { NextRequest, NextResponse } from "next/server";
import { requireSiteOwner } from "@/lib/siteAuth";
import { createClient } from "@supabase/supabase-js";
import { getAdReviewStatus } from "@/lib/googleAds";

export async function GET(req: NextRequest) {
  const siteId = req.nextUrl.searchParams.get("siteId");
  if (!siteId) return NextResponse.json({ error: "Missing siteId" }, { status: 400 });
  const owner = await requireSiteOwner(siteId);
  if (!owner.ok) return owner.response;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: site } = await supabase
    .from("onboarding_submissions")
    .select("google_ads_customer_id, generated_ads")
    .eq("id", siteId)
    .single();

  if (!site?.google_ads_customer_id) {
    return NextResponse.json({ error: "No Google Ads account connected" }, { status: 404 });
  }

  try {
    const statusMap = await getAdReviewStatus(site.google_ads_customer_id);
    return NextResponse.json({ ok: true, statusMap });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
