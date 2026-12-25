import { notFound } from "next/navigation";
import { Metadata } from "next";
import GeneratedSite from "@/app/components/GeneratedSite";
import PreviewBar from "@/app/components/PreviewBar";
import { getPreview } from "@/lib/previews";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private website draft | PietPilot",
  description: "A private website draft made by PietPilot.",
  robots: { index: false, follow: false, noarchive: true },
};

export default async function PreviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const preview = await getPreview(token);
  if (!preview) notFound();
  const p = preview.prospects;

  return (
    <>
      <GeneratedSite
        basePath={`/preview/${token}`}
        data={{
          id: preview.id,
          businessName: p.business_name,
          trade: p.trade,
          area: p.area,
          phone: p.phone || "",
          hours: "",
          template: preview.template,
          copy: preview.copy,
          isPreview: true,
        }}
      />
      <PreviewBar token={token} businessName={p.business_name} expiresAt={preview.expires_at} />
    </>
  );
}
