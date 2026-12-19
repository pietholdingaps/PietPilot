import { createClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { isSiteOffline } from "@/lib/siteStatus";
import { Metadata } from "next";
import { headers } from "next/headers";
import GeneratedSite from "@/app/components/GeneratedSite";
import { GeneratedSiteCopy } from "@/lib/siteTypes";
import { generateServiceDescription } from "@/lib/serviceDescriptions";
import { buildSiteMetadata, buildLocalBusinessSchema } from "@/lib/seo";

// Extract a number + unit match from free text (supports English and Danish)
function extractNumber(text: string, unitPattern: RegExp): string | null {
  const m = text.match(new RegExp(`(\\d[\\d,\\.]*)[\\s\\+]*(${unitPattern.source})`, "i"));
  return m ? m[1].replace(/[,\.]/g, "") : null;
}

export const dynamic = "force-dynamic";

// ── SEO Metadata ────────────────────────────────────────────────────────────
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data } = await supabase.from("onboarding_submissions")
    .select("business_name, trade, area, phone, email, hours, license_number, slug, generated_copy")
    .eq("id", id).single();
  if (!data) return { title: "PietPilot" };
  const copy = data.generated_copy as { stats?: { value: string; label: string }[] } | null;
  const meta = buildSiteMetadata({
    businessName: data.business_name || "Your Business",
    trade: data.trade || "",
    area: data.area || "",
    phone: data.phone || "",
    email: data.email || "",
    hours: data.hours || "",
    licenseNumber: data.license_number || "",
    slug: data.slug || undefined,
    siteId: id,
    stats: copy?.stats,
  });
  // Noindex /site/[id] if a slug exists — Google should index /slug instead
  if (data.slug) meta.robots = { index: false, follow: true };
  return meta;
}

// Strip double "License #License #" from any string recursively
function stripDoubleLicense(obj: unknown): unknown {
  if (typeof obj === "string") return obj.replace(/license\s*#\s*license\s*#\s*/gi, "License #");
  if (Array.isArray(obj)) return obj.map(stripDoubleLicense);
  if (obj && typeof obj === "object")
    return Object.fromEntries(Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, stripDoubleLicense(v)]));
  return obj;
}

// Parse raw services string into array — same logic as generate-site
function parseServices(raw: string): string[] {
  if (!raw || raw.trim() === "—") return [];
  return raw
    .split(/[\n,;•\-–]+/)
    .map((s) => s.replace(/^\d+[\.\)]\s*/, "").trim())
    .filter((s) => s.length > 1 && s.length < 80)
    .slice(0, 20);
}

const fallbackCopy = (businessName: string, trade: string, area: string, licenseNumber: string, rawServices: string): GeneratedSiteCopy => {
  // Use customer's actual services — never hardcoded generics
  const services = parseServices(rawServices);
  const serviceList = services.length > 0 ? services : [`${trade || "Trade"} services`];
  const licLine = licenseNumber
    ? `Licensed — License #${licenseNumber}.`
    : "";
  // Strip trailing "service/services" from trade so headline never says "Roofing Services services..."
  const tradeName = (trade || "Trusted local").replace(/\s*services?\s*$/i, "").trim() || "Trusted local";
  return {
    headline: `${tradeName} services you can count on`,
    subheadline: `${businessName || "We"} proudly serve ${area || "the local area"} with fast, reliable work and honest pricing.`,
    about: `${businessName || "Our team"} serves ${area || "the local area"} with professional ${trade || "trade"} work. We get the job done right the first time, with honest pricing and clear communication every step of the way.`,
    servicesIntro: `Here's what ${businessName || "we"} can help you with:`,
    services: serviceList,
    allServices: serviceList,
    ctaText: "Get a Free Quote",
    trustLine: `Proudly serving ${area || "your area"}`,
    responsePromise: "Get in touch and we'll get back to you as soon as possible.",
    guaranteeLine: licLine,
    whyChooseUs: {
      title: `Why choose ${businessName || "us"}?`,
      points: [
        "Local, reliable, and easy to reach",
        "Honest pricing with no surprises",
        "Quality work, done right the first time",
      ],
    },
    process: [
      { title: "Reach out", description: "Call, message, or fill out our form and tell us what you need." },
      { title: "Free assessment", description: "We visit (or review your details) and give you a clear, honest quote." },
      { title: "We get to work", description: "Our team shows up on time and gets the job done right." },
      { title: "Job complete", description: `${businessName || "We"} keep${businessName ? "s" : ""} you informed throughout and walk you through the finished work.` },
    ],
    serviceDetails: serviceList.map((title) => ({
      title,
      slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
      description: generateServiceDescription(title, businessName, area || "the local area"),
      faqs: [
        { question: `How much does ${title.toLowerCase()} cost?`, answer: `Pricing depends on the scope of your project. Contact ${businessName || "us"} for a free quote.` },
        { question: "How soon can you start?", answer: "We aim to respond quickly — get in touch and we'll find a time that works for you." },
        { question: "Do you offer a guarantee?", answer: licenseNumber ? `We stand behind our work — ${businessName || "we"} ${businessName ? "is" : "are"} licensed (License #${licenseNumber}).` : `We stand behind the quality of our work. Get in touch to discuss your specific project.` },
      ],
    })),
  };
};

export default async function GeneratedSitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const reqHeaders = await headers();
  const isCustomDomain = reqHeaders.get("x-custom-domain") === "1";

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: submission } = await supabase
    .from("onboarding_submissions")
    .select("*")
    .eq("id", id)
    .single();

  if (!submission || isSiteOffline(submission)) notFound();

  // Strip "License #" prefix from the raw DB value so we never get "License #License #TX-123"
  const licenseClean = (submission.license_number || "").replace(/^license\s*#?\s*/i, "").trim();

  const rawCopy: GeneratedSiteCopy =
    submission.generated_copy || fallbackCopy(submission.business_name, submission.trade, submission.area, licenseClean, submission.services || "");

  // Run stripDoubleLicense on EVERY string in the copy — catches any old saved copy with the bug
  const copy = stripDoubleLicense(rawCopy) as GeneratedSiteCopy;

  // Fix "Services services" / "Service services" double-word bug in headline
  if (typeof copy.headline === "string") {
    copy.headline = copy.headline.replace(/\bservices?\s+services?\b/gi, "services");
  }

  // ── STATS OVERRIDE ────────────────────────────────────────────────────────
  // Re-extract real numbers from raw onboarding fields at render time.
  // This guarantees the live site always shows the correct stats even if the
  // AI stored wrong defaults ("5+", "200+") during an earlier generation.
  // Search ALL free-text fields — owners sometimes put years in why_choose_us or services
  const rawExp = [submission.experience, submission.about, submission.why_choose_us, submission.services]
    .filter(Boolean).join(" ");
  const yearsRaw  = extractNumber(rawExp, /year|years|yr|yrs|år|årig/);
  const jobsRaw   = extractNumber(rawExp, /job|jobs|project|projects|home|homes|roof|roofs|house|houses|property|properties|customer|customers|client|clients|repair|repairs|install|installations|vehicle|vehicles|system|systems|unit|units|opgave|opgaver|kunde|kunder/);
  // Build stats only from real data — dedicated fields first, fallback to free text
  const getYearsId = (): string | null => {
    if (submission.years_in_business) { const n = (submission.years_in_business as string).match(/\d+/); if (n) return `${n[0]}+`; }
    const m = rawExp.match(/(\d+)\s*\+?\s*(year|years|yr|yrs|år|årig)/i);
    return m ? `${m[1]}+` : null;
  };
  const getJobsId = (): string | null => {
    if (submission.jobs_completed) { const n = (submission.jobs_completed as string).match(/\d+/); if (n) return `${parseInt(n[0]).toLocaleString("en")}+`; }
    const m = rawExp.match(/(\d[\d,\.]+)\s*\+?\s*(?:\w+\s+)?(job|jobs|project|projects|home|homes|roof|roofs|customer|customers|client|clients)/i);
    return m ? `${m[1].replace(/[,\.]/g, "")}+` : null;
  };
  const yearsValId = getYearsId();
  const jobsValId  = getJobsId();
  const realStatsId: { value: string; label: string }[] = [];
  if (yearsValId) realStatsId.push({ value: yearsValId, label: "Years in Business" });
  if (jobsValId)  realStatsId.push({ value: jobsValId,  label: "Jobs Completed" });
  if (submission.license_number) realStatsId.push({ value: "✓", label: "Licensed" });
  (copy as GeneratedSiteCopy).stats = realStatsId;

  // ── SERVICE DESCRIPTION OVERRIDE ─────────────────────────────────────────
  // If any stored serviceDetail description is the old generic template,
  // replace it with a smart category-specific description.
  // Regex catches the two known generic patterns from previous code.
  const genericPattern = /provide professional .+ services across|Done right, on time/i;
  if (Array.isArray(copy.serviceDetails)) {
    copy.serviceDetails = copy.serviceDetails.map((d) => {
      if (!d.description || genericPattern.test(d.description)) {
        return {
          ...d,
          description: generateServiceDescription(d.title, submission.business_name || "", submission.area || ""),
        };
      }
      return d;
    });
  }

  const localBusinessSchema = buildLocalBusinessSchema({
    businessName: submission.business_name || "Your Business",
    trade: submission.trade || "",
    area: submission.area || "",
    phone: submission.phone || "",
    email: submission.email || "",
    address: submission.address || "",
    hours: submission.hours || "",
    licenseNumber: submission.license_number || "",
    slug: submission.slug || undefined,
    siteId: id,
    stats: (copy as { stats?: { value: string; label: string }[] } | null)?.stats,
  });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessSchema) }} />
    <GeneratedSite
      data={{
        id,
        businessName: submission.business_name || "Your Business",
        trade: submission.trade || "",
        area: submission.area || "",
        phone: submission.phone || "",
        email: submission.email || "",
        address: submission.address || "",
        licenseNumber: (submission.license_number || "").replace(/^license\s*#?\s*/i, "").trim(),
        logoUrl: submission.logo_url || "",
        hours: submission.hours || "",
        template: submission.template || "classic",
        copy,
        projectPhotos: submission.project_photos || [],
        reviews: submission.reviews && submission.reviews.length > 0
          ? submission.reviews
          : submission.review_text
            ? [{ text: submission.review_text, author: submission.review_author || "" }]
            : [],
        ownerName: submission.owner_name || "",
        ownerBio: submission.owner_bio || "",
        ownerPhotoUrl: submission.owner_photo_url || "",
        customImages: submission.custom_images || undefined,
        hiddenSections: submission.hidden_sections || [],
        sectionOrder: submission.section_order || undefined,
        trustpilotUrl: submission.trustpilot_url || "",
        googleReviewsUrl: submission.google_reviews_url || "",
        googleAdsCustomerId: submission.google_ads_customer_id || undefined,
        googleAdsConversionLabel: submission.google_ads_conversion_label || undefined,
      }}
      basePath={isCustomDomain ? "" : undefined}
    />
    </>
  );
}
