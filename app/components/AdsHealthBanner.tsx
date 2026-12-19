"use client";

import { useEffect, useState } from "react";

type Problem = "account_suspended" | "paused_in_google" | "not_showing";

const COPY: Record<Problem, { title: string; body: string; steps: string[]; cta: string; href: string }> = {
  not_showing: {
    title: "Your ads haven't shown for 3 days",
    body: "The most common reason is that Google couldn't charge your card. Google pauses your ads until the payment is fixed. PietPilot can't do this for you, because you pay Google directly, but it only takes a couple of minutes:",
    steps: [
      "Open Google Ads billing (button below) and sign in.",
      "Check that your card is valid, or add a new one.",
      "If there's an outstanding balance, click \"Make a payment\".",
      "Your ads start again automatically, usually within a few hours.",
    ],
    cta: "Open Google Ads billing ↗",
    href: "https://ads.google.com/aw/billing/summary",
  },
  account_suspended: {
    title: "Google has suspended your Google Ads account",
    body: "Your ads can't run until this is resolved in Google Ads.",
    steps: [
      "Open Google Ads and sign in.",
      "Read the red notice at the top. It explains what Google needs from you.",
      "Complete the steps Google asks for, such as advertiser verification or a payment.",
    ],
    cta: "Open Google Ads ↗",
    href: "https://ads.google.com/aw/overview",
  },
  paused_in_google: {
    title: "Your campaign is paused inside Google Ads",
    body: "It was paused directly in Google Ads, so it isn't running even though PietPilot shows it as active.",
    steps: [
      "Go to the Google Ads page in PietPilot.",
      "Pause the campaign and resume it again. This restarts it in Google.",
    ],
    cta: "Open Google Ads ↗",
    href: "https://ads.google.com/aw/campaigns",
  },
};

export default function AdsHealthBanner({ siteId }: { siteId: string | null | undefined }) {
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    if (!siteId) return;
    fetch(`/api/ads-health?site=${siteId}`)
      .then(r => (r.ok ? r.json() : { problem: null }))
      .then(d => setProblem(d.problem || null))
      .catch(() => {});
  }, [siteId]);

  if (!problem) return null;
  const c = COPY[problem];

  return (
    <div className="rounded-2xl border border-red-500/30 bg-red-500/[0.06] p-6 mb-6">
      <div className="flex items-start gap-3">
        <span className="text-xl leading-none">⚠️</span>
        <div className="flex-1">
          <p className="font-extrabold text-red-300">{c.title}</p>
          <p className="text-sm text-white/70 mt-1">{c.body}</p>
          <ol className="text-sm text-white/70 mt-3 space-y-1 list-decimal list-inside">
            {c.steps.map(s => <li key={s}>{s}</li>)}
          </ol>
          <a
            href={c.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block mt-4 bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] text-sm font-bold px-5 py-2.5 rounded-lg transition-colors"
          >
            {c.cta}
          </a>
        </div>
      </div>
    </div>
  );
}
