import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { pauseResumeCampaign } from "@/lib/googleAds";

// Raw body needed for Stripe signature verification
export const runtime = "nodejs";

type CampaignRow = {
  id: string;
  paused?: boolean;
  googleCampaignId?: string;
  [key: string]: unknown;
};

async function pauseAllCampaigns(siteId: string) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: site } = await supabase
    .from("onboarding_submissions")
    .select("generated_ads, google_ads_customer_id")
    .eq("id", siteId)
    .single();

  if (!site?.generated_ads) return;

  const adsData = site.generated_ads as { campaigns?: CampaignRow[] };
  const campaigns = adsData.campaigns || [];
  const customerId = site.google_ads_customer_id as string | undefined;

  for (const camp of campaigns) {
    if (!camp.paused && camp.googleCampaignId && customerId) {
      await pauseResumeCampaign(customerId, camp.googleCampaignId, true).catch(e =>
        console.error(`Failed to pause campaign ${camp.googleCampaignId}:`, e)
      );
    }
  }

  // Mark all campaigns as paused in DB
  const updated = campaigns.map(c => ({ ...c, paused: true }));
  await supabase
    .from("onboarding_submissions")
    .update({ generated_ads: { ...adsData, campaigns: updated } })
    .eq("id", siteId);
}

export async function POST(req: NextRequest) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error("STRIPE_WEBHOOK_SECRET not set");
    return NextResponse.json({ error: "Webhook secret not configured" }, { status: 500 });
  }

  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig) {
    return NextResponse.json({ error: "No signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err) {
    console.error("Webhook signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  async function getSitesByCustomerId(customerId: string) {
    const customer = await stripe.customers.retrieve(customerId) as Stripe.Customer;
    const email = customer.email;
    if (!email) return [];

    const { data } = await supabase
      .from("onboarding_submissions")
      .select("id")
      .or(`owner_email.eq.${email},email.eq.${email}`);

    return data || [];
  }

  switch (event.type) {
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      const sites = await getSitesByCustomerId(sub.customer as string);

      for (const site of sites) {
        await supabase
          .from("onboarding_submissions")
          .update({ stripe_subscription_status: "canceled" })
          .eq("id", site.id);

        // Pause all active Google Ads campaigns
        await pauseAllCampaigns(site.id);
      }
      break;
    }

    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      const sites = await getSitesByCustomerId(sub.customer as string);

      for (const site of sites) {
        await supabase
          .from("onboarding_submissions")
          .update({ stripe_subscription_status: sub.status })
          .eq("id", site.id);

        // If subscription is now canceled/unpaid, pause Google Ads
        if (sub.status === "canceled" || sub.status === "unpaid") {
          await pauseAllCampaigns(site.id);
        }
      }
      break;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      if (!invoice.customer) break;
      const sites = await getSitesByCustomerId(invoice.customer as string);

      for (const site of sites) {
        await supabase
          .from("onboarding_submissions")
          .update({ stripe_subscription_status: "past_due" })
          .eq("id", site.id);
      }
      break;
    }

    case "invoice.payment_succeeded": {
      const invoice = event.data.object as Stripe.Invoice;
      if (!invoice.customer) break;
      const sites = await getSitesByCustomerId(invoice.customer as string);

      for (const site of sites) {
        await supabase
          .from("onboarding_submissions")
          .update({ stripe_subscription_status: "active" })
          .eq("id", site.id);
      }
      break;
    }

    default:
      // Ignore other events
      break;
  }

  return NextResponse.json({ received: true });
}
