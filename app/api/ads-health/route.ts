import { NextRequest, NextResponse } from "next/server";
import { requireSiteOwner } from "@/lib/siteAuth";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { getAdsHealth } from "@/lib/googleAds";

type Campaign = { googleCampaignId?: string; paused?: boolean; startedAt?: string };

export async function GET(req: NextRequest) {
  const siteId = req.nextUrl.searchParams.get("site");
  const owner = await requireSiteOwner(siteId);
  if (!owner.ok) return owner.response;

  const { data: site } = await createSupabaseAdmin()
    .from("onboarding_submissions")
    .select("generated_ads, google_ads_customer_id")
    .eq("id", siteId!)
    .single();

  const customerId = site?.google_ads_customer_id as string | undefined;
  const campaigns = ((site?.generated_ads as { campaigns?: Campaign[] })?.campaigns || [])
    .filter(c => c.googleCampaignId && !c.paused)
    .map(c => ({ googleCampaignId: c.googleCampaignId!, startedAt: c.startedAt }));

  if (!customerId || !campaigns.length) return NextResponse.json({ problem: null });

  try {
    const problem = await getAdsHealth(customerId, campaigns);
    return NextResponse.json({ problem });
  } catch (e) {
    // Never show a scary banner because our own check failed
    console.error("ads-health error:", e instanceof Error ? e.message : e);
    return NextResponse.json({ problem: null });
  }
}
