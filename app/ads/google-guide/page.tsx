"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";

export default function GoogleGuidePage() {
  return <Suspense fallback={null}><GoogleGuideInner /></Suspense>;
}

function GoogleGuideInner() {
  const searchParams = useSearchParams();
  const siteId = searchParams.get("site");
  const backUrl = siteId ? `/ads?site=${siteId}` : "/ads";
  const nextUrl = siteId ? `/ads?site=${siteId}&step=3` : "/ads?step=3";

  return (
    <div className="min-h-screen bg-[#0b1220] text-[#eef1f6] flex flex-col">
      {/* Nav */}
      <div className="border-b border-white/[0.06]">
        <div className="max-w-2xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/">
            <img src="/logo.png" alt="PietPilot" className="h-36" />
          </Link>
          <Link href={backUrl} className="text-white/30 text-sm hover:text-white transition-colors">← Back</Link>
        </div>
      </div>

      <div className="flex flex-col items-center px-6 pt-10 pb-16">
      <div className="w-full max-w-2xl">

        <h1 className="text-3xl font-extrabold tracking-tight mb-2 text-center">How to create your Google Ads account</h1>
        <p className="text-white/40 text-sm text-center mb-8">Watch this short guide — it walks you through every step.</p>

        {/* Video */}
        <div className="rounded-2xl overflow-hidden border border-white/10 mb-8 bg-black">
          <video
            controls
            className="w-full"
            poster="/images/google-ads-guide-thumb.jpg"
          >
            <source src="/videos/google-ads-guide.mp4" type="video/mp4" />
          </video>
        </div>

        {/* CTA buttons */}
        <a
          href="https://ads.google.com"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full flex items-center justify-center gap-2 bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white font-bold text-base py-4 rounded-xl transition-colors mb-4"
        >
          Open Google Ads ↗
        </a>

        <Link
          href={nextUrl}
          className="w-full flex items-center justify-center bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-extrabold text-base py-4 rounded-xl transition-colors"
        >
          I&apos;ve created my account →
        </Link>

      </div>
      </div>
    </div>
  );
}
