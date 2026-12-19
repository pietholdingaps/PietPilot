import { createClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { isSiteOffline } from "@/lib/siteStatus";
import { Metadata } from "next";
import GeneratedSite from "@/app/components/GeneratedSite";
import { GeneratedSiteCopy } from "@/lib/siteTypes";
import { buildSiteMetadata, buildLocalBusinessSchema } from "@/lib/seo";

function extractNumber(text: string, unitPattern: RegExp): string | null {
  const m = text.match(new RegExp(`(\\d[\\d,\\.]*)[\\s\\+]*(${unitPattern.source})`, "i"));
  return m ? m[1].replace(/[,\.]/g, "") : null;
}

function stripDoubleLicense(obj: unknown): unknown {
  if (typeof obj === "string") return obj.replace(/license\s*#\s*license\s*#\s*/gi, "License #");
  if (Array.isArray(obj)) return obj.map(stripDoubleLicense);
  if (obj && typeof obj === "object")
    return Object.fromEntries(Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, stripDoubleLicense(v)]));
  return obj;
}

export const dynamic = "force-dynamic";

const RESERVED = ["api", "dashboard", "onboarding", "site", "leads", "ads", "profile", "login", "contact", "sitemap", "robots"];

async function getSiteBySlug(slug: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data } = await supabase.from("onboarding_submissions").select("*").eq("slug", slug).single();
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (RESERVED.includes(slug)) return { title: "PietPilot" };
  const data = await getSiteBySlug(slug);
  if (!data) return { title: "PietPilot" };
  const copy = data.generated_copy as { stats?: { value: string; label: string }[] } | null;
  return buildSiteMetadata({
    businessName: data.business_name || "Your Business",
    trade: data.trade || "",
    area: data.area || "",
    phone: data.phone || "",
    email: data.email || "",
    hours: data.hours || "",
    licenseNumber: data.license_number || "",
    slug,
    siteId: data.id,
    stats: copy?.stats,
  });
}

export default async function SlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const slugBasePath = `/${slug}`;
  if (RESERVED.includes(slug)) notFound();

  const submission = await getSiteBySlug(slug);
  if (!submission || isSiteOffline(submission)) notFound();

  const rawCopy = (submission.generated_copy || {}) as GeneratedSiteCopy;
  const copy = stripDoubleLicense(rawCopy) as GeneratedSiteCopy;

  // If services missing (AI generation never ran), parse from raw text
  if (!copy.services || copy.services.length === 0) {
    const raw = submission.services || "";
    copy.services = raw.trim()
      ? raw.split(/[\n,]+/).map((s: string) => s.replace(/^[\s\-\*\d\.]+/, "").trim()).filter((s: string) => s.length > 1)
      : [];
  }
  // Build serviceDetails from services if missing (needed for nav dropdown)
  if (!copy.serviceDetails || copy.serviceDetails.length === 0) {
    copy.serviceDetails = copy.services.map((s: string) => ({
      title: s,
      slug: s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
      description: "",
    }));
  }

  // About text fallback — max 2 sentences to keep it clean
  if (!copy.about) {
    const rawAbout = submission.about || submission.experience || "";
    if (rawAbout) {
      const sentences = rawAbout.match(/[^.!?]+[.!?]+/g) || [];
      copy.about = sentences.slice(0, 2).join(" ").trim() || rawAbout.slice(0, 200).trim();
    } else {
      copy.about = `${submission.business_name || "We"} are a trusted ${(submission.trade || "trade").toLowerCase()} company serving ${submission.area || "the local area"} with quality workmanship and honest pricing.`;
    }
  }
  // Guarantee line fallback
  if (!copy.guaranteeLine) {
    copy.guaranteeLine = submission.license_number
      ? `Licensed — License #${submission.license_number.replace(/^license\s*#?\s*/i, "").trim()}`
      : "";
  }

  // Headline fallback if AI generation never ran
  if (!copy.headline) {
    const yrs = submission.years_in_business?.match(/\d+/)?.[0];
    const trade = submission.trade || "Trade";
    const area = submission.area || "";
    copy.headline = yrs
      ? `${yrs} Years of Trusted ${trade} Across ${area}`.trim()
      : `Professional ${trade} Services${area ? ` in ${area}` : ""}`;
  }

  // Subheadline fallback — short and punchy, never dump raw about text
  if (!copy.subheadline) {
    const name = submission.business_name || "We";
    const trade = (submission.trade || "trade services").toLowerCase();
    const area = submission.area ? ` in ${submission.area}` : "";
    copy.subheadline = `${name} delivers honest, high-quality ${trade}${area} — built on craftsmanship and trust.`;
  }

  // Fix headline double-word bug
  if (typeof copy.headline === "string") {
    copy.headline = copy.headline.replace(/\bservices?\s+services?\b/gi, "services");
  }

  // Build stats only from real data — dedicated fields first, fallback to free text
  const getYears = (): string | null => {
    if (submission.years_in_business) { const n = submission.years_in_business.match(/\d+/); if (n) return `${n[0]}+`; }
    const allText = [submission.experience, submission.about, submission.why_choose_us, submission.services].filter(Boolean).join(" ");
    return extractNumber(allText, /year|years|yr|yrs|år|årig/) ? extractNumber(allText, /year|years|yr|yrs|å|årig/) + "+" : null;
  };
  const getJobs = (): string | null => {
    if (submission.jobs_completed) { const n = submission.jobs_completed.match(/\d+/); if (n) return `${parseInt(n[0]).toLocaleString("en")}+`; }
    const allText = [submission.experience, submission.about, submission.why_choose_us, submission.services].filter(Boolean).join(" ");
    const m = allText.match(/(\d[\d,\.]+)\s*\+?\s*(?:\w+\s+)?(job|jobs|project|projects|home|homes|roof|roofs|customer|customers|client|clients)/i);
    return m ? `${m[1].replace(/[,\.]/g, "")}+` : null;
  };
  const yearsVal = getYears();
  const jobsVal = getJobs();
  // Only show stats we actually have real data for
  const realStats: { value: string; label: string }[] = [];
  if (yearsVal) realStats.push({ value: yearsVal, label: "Years in Business" });
  if (jobsVal)  realStats.push({ value: jobsVal,  label: "Jobs Completed" });
  if (submission.license_number) realStats.push({ value: "✓", label: "Licensed" });
  copy.stats = realStats;

  const localBusinessSchema = buildLocalBusinessSchema({
    businessName: submission.business_name || "Your Business",
    trade: submission.trade || "",
    area: submission.area || "",
    phone: submission.phone || "",
    email: submission.email || "",
    address: submission.address || "",
    hours: submission.hours || "",
    licenseNumber: submission.license_number || "",
    slug,
    siteId: submission.id,
  });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessSchema) }} />
      <GeneratedSite
        data={{
          id: submission.id,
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
          reviews: submission.reviews?.length > 0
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
        basePath={slugBasePath}
      />
    </>
  );
}
