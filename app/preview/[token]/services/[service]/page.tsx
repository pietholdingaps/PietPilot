import { notFound } from "next/navigation";
import { Metadata } from "next";
import { themes } from "@/app/components/GeneratedSite";
import PreviewBar from "@/app/components/PreviewBar";
import { getPreview } from "@/lib/previews";
import { getPhotoForService } from "@/lib/stockPhotos";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private website draft | PietPilot",
  robots: { index: false, follow: false, noarchive: true },
};

export default async function PreviewServicePage({ params }: { params: Promise<{ token: string; service: string }> }) {
  const { token, service } = await params;
  const preview = await getPreview(token);
  const index = preview?.copy.serviceDetails.findIndex((s) => s.slug === service) ?? -1;
  if (!preview || index < 0) notFound();

  const p = preview.prospects;
  const detail = preview.copy.serviceDetails[index];
  const theme = themes[preview.template] || themes.classic;

  return (
    <>
      <div className="min-h-screen font-sans antialiased" style={{ background: theme.bg, color: theme.text }}>
        <nav className="border-b" style={{ borderColor: `${theme.text}10` }}>
          <div className="max-w-4xl mx-auto px-6 h-[72px] flex items-center justify-between">
            <span className="text-lg font-extrabold tracking-tight">{p.business_name}</span>
            <a href={`/preview/${token}`} className="text-sm font-medium" style={{ color: theme.muted }}>← Home</a>
          </div>
        </nav>
        <main className="max-w-4xl mx-auto px-6 py-14">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight mb-8">{detail.title}</h1>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={getPhotoForService(detail.title, p.trade, index)} alt="" className="w-full h-72 sm:h-96 object-cover rounded-2xl mb-10" />
          <div className="text-lg leading-relaxed whitespace-pre-line mb-10" style={{ color: theme.muted }}>{detail.description}</div>
          <a href={`/preview/${token}#contact`} style={{ background: theme.accent, color: theme.accentText }} className="inline-block font-bold px-8 py-4 rounded-xl">
            {preview.copy.ctaText}
          </a>
        </main>
      </div>
      <PreviewBar token={token} businessName={p.business_name} expiresAt={preview.expires_at} />
    </>
  );
}
