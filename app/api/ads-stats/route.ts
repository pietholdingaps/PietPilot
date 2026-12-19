import { NextRequest, NextResponse } from "next/server";
import { requireSiteOwner } from "@/lib/siteAuth";
import { createClient } from "@supabase/supabase-js";
import { getCampaignStats } from "@/lib/googleAds";

export async function GET(req: NextRequest) {
  const siteId = req.nextUrl.searchParams.get("site");
  if (!siteId) return NextResponse.json({ error: "Missing site" }, { status: 400 });
  const owner = await requireSiteOwner(siteId);
  if (!owner.ok) return owner.response;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: site } = await supabase
    .from("onboarding_submissions")
    .select("generated_ads, google_ads_customer_id")
    .eq("id", siteId)
    .single();

  if (!site?.google_ads_customer_id) {
    return NextResponse.json({ stats: {}, totals: { clicks: 0, costUsd: 0, conversions: 0 } });
  }

  const customerId = site.google_ads_customer_id as string;
  const campaigns = (site.generated_ads as { campaigns?: { id: string; googleCampaignId?: string }[] })?.campaigns || [];

  const statsMap: Record<string, { clicks: number; impressions: number; costUsd: number; conversions: number }> = {};
  let totalClicks = 0;
  let totalCost = 0;
  let totalConversions = 0;
  let lastError: string | null = null;

  await Promise.all(
    campaigns
      .filter(c => c.googleCampaignId)
      .map(async c => {
        try {
          const s = await getCampaignStats(customerId, c.googleCampaignId!);
          statsMap[c.id] = s;
          totalClicks += s.clicks;
          totalCost += s.costUsd;
          totalConversions += s.conversions;
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.error(`Stats error for campaign ${c.id}:`, msg);
          lastError = msg;
        }
      })
  );

  return NextResponse.json({
    stats: statsMap,
    totals: { clicks: totalClicks, costUsd: totalCost, conversions: totalConversions },
    ...(lastError ? { error: lastError } : {}),
  });
}
