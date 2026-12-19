import { NextRequest, NextResponse } from "next/server";
import { requireSiteOwner } from "@/lib/siteAuth";
import { createClient } from "@supabase/supabase-js";
import { pauseResumeCampaign, updateCampaignBudget, deleteCampaign as deleteGoogleCampaign } from "@/lib/googleAds";

type CampaignRow = {
  id: string;
  paused?: boolean;
  dailyBudget?: number;
  googleCampaignId?: string;
  googleAdGroupId?: string;
  googleBudgetId?: string;
  googleLinked?: boolean;
  [key: string]: unknown;
};

export async function POST(req: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const { siteId, campaignId, paused, dailyBudget, deleteCampaign } = await req.json();
  if (!siteId) return NextResponse.json({ error: "Missing siteId" }, { status: 400 });
  const owner = await requireSiteOwner(siteId);
  if (!owner.ok) return owner.response;

  const { data: current } = await supabase
    .from("onboarding_submissions")
    .select("generated_ads, google_ads_customer_id")
    .eq("id", siteId)
    .single();

  const data = current?.generated_ads as { campaigns?: CampaignRow[] } | null;
  let campaigns: CampaignRow[] = data?.campaigns || [];
  const customerId = current?.google_ads_customer_id as string | undefined;

  if (campaignId) {
    const camp = campaigns.find(c => c.id === campaignId);

    if (deleteCampaign) {
      // Delete from Google Ads if linked
      if (camp?.googleCampaignId && customerId) {
        await deleteGoogleCampaign(customerId, camp.googleCampaignId).catch(e =>
          console.error("Google Ads delete error:", e)
        );
      }
      campaigns = campaigns.filter(c => c.id !== campaignId);
    } else {
      // Pause/resume in Google Ads if linked
      if (paused !== undefined && camp?.googleCampaignId && customerId) {
        await pauseResumeCampaign(customerId, camp.googleCampaignId, paused).catch(e =>
          console.error("Google Ads pause error:", e)
        );
      }
      // Update budget in Google Ads if linked
      if (dailyBudget !== undefined && camp?.googleBudgetId && customerId) {
        await updateCampaignBudget(customerId, camp.googleBudgetId, dailyBudget).catch(e =>
          console.error("Google Ads budget error:", e)
        );
      }
      campaigns = campaigns.map(c => c.id === campaignId ? {
        ...c,
        ...(paused !== undefined && { paused }),
        ...(dailyBudget !== undefined && { dailyBudget }),
      } : c);
    }
  }

  // Merge campaigns back into existing generated_ads — don't wipe other fields
  const updatedAds = { ...(data || {}), campaigns };
  await supabase.from("onboarding_submissions").update({
    generated_ads: updatedAds
  }).eq("id", siteId);

  return NextResponse.json({ ok: true, campaigns });
}
