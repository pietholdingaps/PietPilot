import { NextRequest, NextResponse } from "next/server";
import { requireSiteOwner } from "@/lib/siteAuth";
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { createGoogleAdsCampaign, updateCampaignBudget, createConversionAction } from "@/lib/googleAds";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

  try {
    const { siteId, focusService, dailyBudget } = await req.json();
    if (!siteId) return NextResponse.json({ error: "Missing siteId" }, { status: 400 });
    const owner = await requireSiteOwner(siteId);
    if (!owner.ok) return owner.response;

    const { data: site } = await supabase
      .from("onboarding_submissions")
      .select("business_name, trade, area, address, services, generated_copy, google_ads_customer_id, slug, custom_domain")
      .eq("id", siteId)
      .single();

    if (!site) return NextResponse.json({ error: "Site not found" }, { status: 404 });

    const businessName = site.business_name || "this business";
    const area = site.area || site.address || "the local area";
    const allServices = (site.generated_copy as { services?: string[] })?.services || site.services?.split(",").map((s: string) => s.trim()) || [];
    const targetService = focusService === "all" ? null : focusService;

    const prompt = `You are a Google Ads expert writing high-converting search ads for a local trade business.

Business: ${businessName}
Trade: ${site.trade}
Location: ${area}
Services: ${allServices.join(", ")}
${targetService ? `FOCUS: Generate ads specifically for "${targetService}" — this is what they want MORE of.` : "FOCUS: Generate general ads covering their main services."}
Daily budget: $${dailyBudget || 20}

Generate 3 Google Search Ad variations. Each ad must have:
- 3 headlines (MAX 30 characters each — count carefully, this is critical)
- 2 descriptions (MAX 90 characters each)
- These must be compelling, specific to their location and trade, and drive calls/inquiries
- NEVER use the owner's first name or personal names in the ads — only use the business name or generic CTAs like "Call Us", "Get a Quote", "Book Today"

STRICT RULES — only use what is confirmed about this business:
- Do NOT write "Free" anything (free estimates, free inspections, free quotes) unless it appears in their services list
- Do NOT write specific response times ("Same Day", "24/7", "Emergency", "Within the Hour")
- Do NOT write "Licensed & Insured" or "Certified" unless confirmed
- Do NOT write specific ratings, stars, or awards ("5-Star", "Top Rated", "#1")
- Do NOT promise services not in their services list
- Use professional, factual language about what they offer based on the info above

Also generate:
- 10 keywords they should target (mix of exact and phrase match, local intent)
- 5 negative keywords (to exclude irrelevant clicks)

Return ONLY valid JSON:
{
  "ads": [
    {
      "headlines": ["Headline 1", "Headline 2", "Headline 3"],
      "descriptions": ["Description 1 max 90 chars", "Description 2 max 90 chars"]
    }
  ],
  "keywords": ["keyword 1", "keyword 2"],
  "negativeKeywords": ["negative 1", "negative 2"],
  "estimatedClicksPerDay": 5,
  "estimatedLeadsPerMonth": 8
}`;

    const msg = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 2000,
      messages: [{ role: "user", content: prompt }],
    });

    const rawFull = (msg.content[0] as { text: string }).text;
    const raw = rawFull.replace(/```json\n?|```/g, "").trim();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ads: any = JSON.parse(raw);

    // Load existing campaigns first
    const { data: existing } = await supabase
      .from("onboarding_submissions")
      .select("generated_ads, google_ads_conversion_label")
      .eq("id", siteId)
      .single();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const existingCampaigns: any[] = (existing?.generated_ads as { campaigns?: any[] })?.campaigns || [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const existingGoogleCampaign = existingCampaigns.find((c: any) => c.googleCampaignId);

    // Try to create/update real Google Ads campaign
    let googleIds: { googleCampaignId: string; googleAdGroupId: string; googleBudgetId: string } | null = null;
    let googleError: string | null = null;
    if (site.google_ads_customer_id) {
      if (existingGoogleCampaign?.googleBudgetId) {
        // Campaign already exists — just update the budget, don't create a new one
        try {
          await updateCampaignBudget(
            site.google_ads_customer_id,
            existingGoogleCampaign.googleBudgetId,
            dailyBudget || existingGoogleCampaign.dailyBudget || 30
          );
          googleIds = {
            googleCampaignId: existingGoogleCampaign.googleCampaignId,
            googleAdGroupId: existingGoogleCampaign.googleAdGroupId,
            googleBudgetId: existingGoogleCampaign.googleBudgetId,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          googleError = msg;
          console.error("Google Ads budget update error:", msg);
          // Fall back to existing IDs even if update failed
          googleIds = {
            googleCampaignId: existingGoogleCampaign.googleCampaignId,
            googleAdGroupId: existingGoogleCampaign.googleAdGroupId,
            googleBudgetId: existingGoogleCampaign.googleBudgetId,
          };
        }
      } else {
        // No existing Google campaign — create a new one + conversion action
        try {
          // Create conversion action first (if not already created)
          if (!existing?.google_ads_conversion_label) {
            const convLabel = await createConversionAction(site.google_ads_customer_id);
            if (convLabel) {
              await supabase.from("onboarding_submissions").update({ google_ads_conversion_label: convLabel }).eq("id", siteId);
            }
          }
          const finalUrl = site.slug
            ? `https://pietpilot.com/${site.slug}`
            : `https://pietpilot.com/site/${siteId}`;
          googleIds = await createGoogleAdsCampaign({
            customerId: site.google_ads_customer_id,
            campaignName: `PietPilot — ${businessName}`,
            dailyBudgetUsd: dailyBudget || 30,
            ads: ads.ads,
            keywords: ads.keywords,
            negativeKeywords: ads.negativeKeywords || [],
            finalUrl,
            focusService: "all",
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          googleError = msg;
          console.error("Google Ads API error:", msg);
        }
      }
    }

    const newCampaign = {
      // Keep existing campaign ID if updating, generate new one if creating
      id: existingGoogleCampaign?.id || `camp_${Date.now()}`,
      ads: ads.ads,
      keywords: ads.keywords,
      focusService: targetService || "all",
      dailyBudget: dailyBudget || existingGoogleCampaign?.dailyBudget || 30,
      paused: existingGoogleCampaign?.paused ?? false,
      startedAt: existingGoogleCampaign?.startedAt || new Date().toISOString(),
      ...(googleIds && {
        googleCampaignId: googleIds.googleCampaignId,
        googleAdGroupId: googleIds.googleAdGroupId,
        googleBudgetId: googleIds.googleBudgetId,
        googleLinked: true,
      }),
    };

    // Replace existing Google campaign or add new one (never accumulate duplicates)
    let campaigns: unknown[];
    if (existingGoogleCampaign) {
      // Replace the existing Google campaign with updated content
      campaigns = existingCampaigns.map((c: { googleCampaignId?: string }) =>
        c.googleCampaignId === existingGoogleCampaign.googleCampaignId ? newCampaign : c
      );
    } else {
      campaigns = [...existingCampaigns, newCampaign];
    }

    await supabase.from("onboarding_submissions").update({
      generated_ads: { campaigns }
    }).eq("id", siteId);

    return NextResponse.json({ ok: true, campaign: newCampaign, campaigns, googleLinked: !!googleIds, googleError });
  } catch (err) {
    console.error("Generate ads error:", err);
    return NextResponse.json({ error: "Could not generate ads" }, { status: 500 });
  }
}
