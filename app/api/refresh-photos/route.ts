import { NextRequest, NextResponse } from "next/server";
import { requireSiteOwner } from "@/lib/siteAuth";
import { createClient } from "@supabase/supabase-js";
import { getPexelsQuery } from "@/lib/pexelsQuery";

export async function POST(req: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { siteId } = await req.json();
  if (!siteId) return NextResponse.json({ error: "Missing siteId" }, { status: 400 });
  const owner = await requireSiteOwner(siteId);
  if (!owner.ok) return owner.response;

  const pexelsKey = process.env.PEXELS_API_KEY;
  if (!pexelsKey) return NextResponse.json({ error: "No Pexels key" }, { status: 500 });

  const { data: site } = await supabase
    .from("onboarding_submissions")
    .select("generated_copy")
    .eq("id", siteId)
    .single();

  if (!site?.generated_copy?.serviceDetails) {
    return NextResponse.json({ error: "No service details found" }, { status: 404 });
  }

  const updatedDetails = await Promise.all(
    site.generated_copy.serviceDetails.map(async (detail: { title: string; slug: string; photo?: string; description?: string; faqs?: unknown[] }) => {
      try {
        const query = encodeURIComponent(getPexelsQuery(detail.title));
        const res = await fetch(
          `https://api.pexels.com/v1/search?query=${query}&per_page=5&orientation=landscape`,
          { headers: { Authorization: pexelsKey } }
        );
        if (!res.ok) return detail;
        const data = await res.json();
        // Pick the best photo: prefer ones where workers/tools are likely
        // Skip photos with very low resolution
        const photos = (data.photos || []).filter((p: { width: number; height: number }) => p.width >= 800);
        if (photos.length === 0) return detail;
        const photo = photos[0];
        return {
          ...detail,
          photo: photo.src.large || photo.src.original,
        };
      } catch {
        return detail;
      }
    })
  );

  const updatedCopy = { ...site.generated_copy, serviceDetails: updatedDetails };

  await supabase
    .from("onboarding_submissions")
    .update({ generated_copy: updatedCopy })
    .eq("id", siteId);

  return NextResponse.json({ ok: true, updated: updatedDetails.length });
}
