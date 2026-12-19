"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseClient } from "@/lib/supabase/client";
import SetupChecklist from "@/app/components/SetupChecklist";
import AdsHealthBanner from "@/app/components/AdsHealthBanner";

type Lead = {
  id: string;
  name: string;
  contact: string;
  email?: string;
  phone?: string;
  message: string;
  created_at: string;
  status: "new" | "contacted" | "done";
};

type AdVariant = { headlines: string[]; descriptions: string[]; paused?: boolean };
type Campaign = {
  id: string;
  ads: AdVariant[];
  keywords?: string[];
  focusService: string;
  paused?: boolean;
  dailyBudget: number;
  startedAt?: string;
  googleCampaignId?: string;
  googleLinked?: boolean;
};
type GeneratedAds = {
  // new format
  campaigns?: Campaign[];
  // old format (legacy)
  ads?: AdVariant[];
  focusService?: string;
  paused?: boolean;
  dailyBudget?: number;
};

type SiteInfo = {
  id: string;
  business_name: string;
  trade: string;
  area: string;
  phone: string;
  email: string;
  address: string;
  hours: string;
  logo_url: string;
  template: string;
  owner_name?: string;
  owner_photo_url?: string;
  account_name?: string;
  slug?: string;
  custom_domain?: string | null;
  project_photos?: string[] | null;
  custom_images?: Record<string, string> | null;
  setup_completed?: Record<string, boolean> | null;
  generated_copy?: { services?: Array<{ photo?: string; customPhoto?: string }>; reviews?: Array<{ text: string }> };
  generated_ads?: GeneratedAds;
  google_ads_connected?: boolean | null;
  google_ads_customer_id?: string | null;
};

export default function Dashboard() {
  return (
    <Suspense fallback={null}>
      <DashboardInner />
    </Suspense>
  );
}

function DashboardInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [siteId, setSiteId] = useState<string | null>(null);
  const [site, setSite] = useState<SiteInfo | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [regenDone, setRegenDone] = useState(false);
  const [refreshingPhotos, setRefreshingPhotos] = useState(false);
  const [photosDone, setPhotosDone] = useState(false);
  const [expandedLead, setExpandedLead] = useState<string | null>(null);

  // ── Setup completed ──
  const [mapsMarking, setMapsMarking] = useState(false);

  async function markMapsDone() {
    if (!siteId) return;
    setMapsMarking(true);
    await fetch("/api/dashboard/edit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, setup_completed: { ...site?.setup_completed, googlemaps: true } }),
    });
    setSite((prev) => prev ? { ...prev, setup_completed: { ...prev.setup_completed, googlemaps: true } } : prev);
    setMapsMarking(false);
  }

  // ── Google Ads ──
  const [adFocus, setAdFocus] = useState("all");
  const [adBudget, setAdBudget] = useState("20");
  const [generatingAds, setGeneratingAds] = useState(false);
  const [generatedAds, setGeneratedAds] = useState<GeneratedAds | null>(null);
  const [adsError, setAdsError] = useState("");
  const [adsTotals, setAdsTotals] = useState<{ clicks: number; costUsd: number } | null>(null);

  async function updateAds(newAds: AdVariant[]) {
    setGeneratedAds((prev) => prev ? { ...prev, ads: newAds } : null);
    await fetch("/api/update-ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, ads: newAds }),
    });
  }

  function toggleAdPause(index: number) {
    if (!generatedAds?.ads) return;
    const updated = generatedAds.ads.map((ad, i) => i === index ? { ...ad, paused: !ad.paused } : ad);
    updateAds(updated);
  }

  function deleteAd(index: number) {
    if (!generatedAds?.ads) return;
    updateAds(generatedAds.ads.filter((_, i) => i !== index));
  }

  async function handleGenerateAds() {
    setGeneratingAds(true); setAdsError("");
    try {
      const res = await fetch("/api/generate-ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId, focusService: adFocus, dailyBudget: Number(adBudget) }),
      });
      const data = await res.json();
      if (!res.ok) { setAdsError(data.error || "Something went wrong"); return; }
      setGeneratedAds(data);
    } catch {
      setAdsError("Could not generate ads. Please try again.");
    } finally {
      setGeneratingAds(false);
    }
  }

  async function updateLeadStatus(leadId: string, status: Lead["status"]) {
    setLeads((prev) => prev.map((l) => l.id === leadId ? { ...l, status } : l));
    await fetch("/api/lead/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId, status }),
    });
  }

  useEffect(() => {
    const siteParam = searchParams.get("site") || localStorage.getItem("pietpilot_site_id");

    async function load() {
      setLoading(true);
      // If no localStorage site, check auth — redirect to login if not signed in
      if (!siteParam) {
        const supabase = createSupabaseClient();
        const authRes = await supabase.auth.getUser();
        const user = authRes.data.user;
        if (!user) {
          router.push("/login?next=/dashboard");
          return;
        }
      }
      const url = siteParam ? `/api/dashboard?site=${siteParam}` : "/api/dashboard";
      try {
        const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}_t=${Date.now()}`, { cache: "no-store" });
        const data = await res.json();
        if (data.site) {
          setSite(data.site);
          setSiteId(data.site.id);
          localStorage.setItem("pietpilot_site_id", data.site.id);
          if (data.site.generated_ads) {
            setGeneratedAds(data.site.generated_ads);
            setAdFocus(data.site.generated_ads.focusService || "all");
            setAdBudget(String(data.site.generated_ads.dailyBudget || 20));
          }
        }
        if (data.leads) setLeads(data.leads);
        // Fetch ads stats in background
        if (data.site?.id && data.site?.google_ads_customer_id) {
          fetch(`/api/ads-stats?site=${data.site.id}`)
            .then(r => r.json())
            .then(s => { if (s.totals) setAdsTotals(s.totals); })
            .catch(() => {});
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [searchParams, router]);

  async function handleRegenerate() {
    if (!siteId || regenerating) return;
    setRegenerating(true);
    setRegenDone(false);
    try {
      await fetch("/api/generate-site", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: siteId }),
      });
      setRegenDone(true);
    } finally {
      setRegenerating(false);
    }
  }

  async function handleRefreshPhotos() {
    if (!siteId || refreshingPhotos) return;
    setRefreshingPhotos(true);
    setPhotosDone(false);
    try {
      await fetch("/api/refresh-photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId }),
      });
      setPhotosDone(true);
    } finally {
      setRefreshingPhotos(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0b1220] text-[#eef1f6] px-6 pt-4 pb-12">
      <div className="max-w-5xl mx-auto">
        {/* HEADER */}
        <div className="flex items-center justify-between mb-10">
          <img src="/logo.png" alt="PietPilot" className="h-36" />
          <button
            onClick={async () => {
              const supabase = createSupabaseClient();
              await supabase.auth.signOut();
              router.push("/login");
            }}
            className="text-white/30 hover:text-white/60 text-sm transition-colors"
          >
            Log out
          </button>
        </div>

        {loading ? (
          <p className="text-white/40 text-sm">Loading…</p>
        ) : !siteId || !site ? (
          <div className="card rounded-2xl p-8">
            <h1 className="text-xl font-extrabold mb-2">No website found</h1>
            <p className="text-white/45 text-sm">
              We couldn't find a website linked to this browser. If you just signed up,
              try opening the link from your confirmation email.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-10">
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight mb-1">
                  Welcome back, {(site.account_name || site.owner_name)?.split(" ")[0] || site.business_name || "there"} 👋
                </h1>
                <p className="text-white/45 text-base">
                  Here's how your website is doing.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href={`/profile?site=${site.id}`}
                  className="border border-white/10 hover:border-white/25 text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors"
                >
                  Profile
                </Link>
                <a
                  href={site.custom_domain ? `https://${site.custom_domain}` : site.slug ? `/${site.slug}` : `/site/${site.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border border-white/10 hover:border-white/25 text-sm font-semibold px-5 py-2.5 rounded-lg transition-colors"
                >
                  View website ↗
                </a>
                <Link
                  href={`/dashboard/edit?site=${site.id}`}
                  className="bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] text-sm font-bold px-5 py-2.5 rounded-lg transition-colors"
                >
                  Edit website
                </Link>
              </div>
            </div>

            {/* GOOGLE ADS PROBLEMS (e.g. card declined) */}
            <AdsHealthBanner siteId={site.id} />

            {/* SETUP CHECKLIST */}
            <SetupChecklist site={site} />

            {/* STATS */}
            <div className="grid sm:grid-cols-3 gap-4 mb-10">
              <div className="card rounded-2xl p-7 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-[#f59e0b] mb-3">Status</div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse flex-none" />
                    <h3 className="text-lg font-bold text-white">Live & published</h3>
                  </div>
                  <p className="text-white/40 text-sm mb-4">{site.trade || "Your business"} · {site.area?.split(",")[0] || "Local area"}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-4 border-t border-white/[0.06]">
                  <a href={site.custom_domain ? `https://${site.custom_domain}` : site.slug ? `/${site.slug}` : `/site/${site.id}`} target="_blank" rel="noopener noreferrer"
                    className="text-center py-2 rounded-xl border border-white/10 hover:border-white/25 transition-colors">
                    <p className="text-xs text-white/40">Website</p>
                    <p className="text-xs font-bold text-[#f59e0b] mt-0.5 truncate px-1">
                      {site.custom_domain || (site.slug ? `/${site.slug}` : "View →")}
                    </p>
                  </a>
                  <div className="text-center py-2 rounded-xl border border-white/10">
                    <p className="text-xs text-white/40">Plan</p>
                    <p className="text-xs font-bold text-white mt-0.5">$149/mo</p>
                  </div>
                </div>
              </div>

              <div className="card rounded-2xl p-7 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-[#f59e0b] mb-3">Leads</div>
                  <div className="flex items-end justify-between mb-4">
                    <div>
                      <h3 className="text-3xl font-extrabold text-white">{leads.length}</h3>
                      <p className="text-white/45 text-sm">{leads.length === 0 ? "No messages yet" : "total received"}</p>
                    </div>
                    <div className="flex items-end gap-1 h-14">
                      {(() => {
                        const days = Array.from({ length: 7 }, (_, i) => {
                          const d = new Date();
                          d.setDate(d.getDate() - (6 - i));
                          return d.toDateString();
                        });
                        const counts = days.map(day =>
                          leads.filter(l => new Date(l.created_at).toDateString() === day).length
                        );
                        const max = Math.max(...counts, 1);
                        return counts.map((count, i) => (
                          <div key={i} className="w-5 rounded-t transition-all"
                            style={{
                              height: `${Math.max(8, (count / max) * 100)}%`,
                              background: count > 0 ? "#f59e0b" : "rgba(255,255,255,0.08)"
                            }}
                          />
                        ));
                      })()}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-4 border-t border-white/[0.06]">
                  <div className="text-center">
                    <p className="text-xl font-extrabold text-[#f59e0b]">{leads.filter(l => l.status === "new").length}</p>
                    <p className="text-xs text-white/30 mt-0.5">New</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xl font-extrabold text-blue-400">{leads.filter(l => l.status === "contacted").length}</p>
                    <p className="text-xs text-white/30 mt-0.5">Contacted</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xl font-extrabold text-green-400">{leads.filter(l => l.status === "done").length}</p>
                    <p className="text-xs text-white/30 mt-0.5">Done</p>
                  </div>
                </div>
              </div>

              {(() => {
                const mapsDone = !!(site?.setup_completed?.googlemaps);
                const mapsSearchUrl = `https://www.google.com/maps/search/${encodeURIComponent((site?.business_name || "") + " " + (site?.area || ""))}`;
                return (
                  <div className="card rounded-2xl p-7 flex flex-col">
                    <div className="flex items-start justify-between mb-3">
                      <div className="text-xs font-bold uppercase tracking-widest text-[#f59e0b]">🗺️ Google Maps</div>
                      {mapsDone && (
                        <div className="flex items-center gap-1.5 bg-green-500/10 border border-green-500/20 rounded-full px-3 py-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-400 flex-none" />
                          <span className="text-green-400 text-xs font-bold">Setup complete</span>
                        </div>
                      )}
                    </div>

                    {!mapsDone ? (
                      <>
                        <h3 className="text-base font-bold text-white mb-1">Get found on Google Maps</h3>
                        <p className="text-white/40 text-sm leading-relaxed mb-4 flex-1">Set up your free Google Business Profile — the #1 thing you can do to get more local customers.</p>
                        <div className="flex flex-col gap-2">
                          <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer"
                            className="flex items-center justify-center w-full py-2.5 rounded-xl bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] text-sm font-bold transition-colors">
                            Set up for free →
                          </a>
                          <button type="button" onClick={markMapsDone} disabled={mapsMarking}
                            className="text-xs text-white/30 hover:text-white/60 transition-colors py-1">
                            {mapsMarking ? "Saving…" : "Already done? Mark as complete ✓"}
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <h3 className="text-base font-bold text-white mb-1">{site?.business_name}</h3>
                        <p className="text-white/40 text-sm mb-4 flex-1">Your Google Business Profile is active. Customers can find and review you on Google Maps.</p>
                        <div className="flex flex-col gap-2">
                          <a href={mapsSearchUrl} target="_blank" rel="noopener noreferrer"
                            className="flex items-center justify-center w-full py-2.5 rounded-xl bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] text-sm font-bold transition-colors">
                            View on Google Maps ↗
                          </a>
                          <a href="https://business.google.com/" target="_blank" rel="noopener noreferrer"
                            className="flex items-center justify-center w-full py-2.5 rounded-xl border border-white/10 hover:border-white/20 text-white/60 hover:text-white text-sm font-medium transition-colors">
                            Edit profile →
                          </a>
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* LEADS + ADS row */}
            <div className="grid md:grid-cols-2 gap-4 mb-10">

            {/* LEADS */}
            <div className="card rounded-2xl p-6 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-white">Leads</h2>
                <div className="flex gap-2 text-xs font-bold">
                  <span className="px-2.5 py-1 rounded-full bg-[#f59e0b]/10 text-[#f59e0b] border border-[#f59e0b]/20">{leads.filter(l => l.status === "new").length} New</span>
                  <span className="px-2.5 py-1 rounded-full bg-white/5 text-white/40 border border-white/10">{leads.filter(l => l.status === "contacted").length} Contacted</span>
                  <span className="px-2.5 py-1 rounded-full bg-white/5 text-white/40 border border-white/10">{leads.filter(l => l.status === "done").length} Done</span>
                </div>
              </div>

              {leads.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-8">
                  <p className="text-3xl mb-3">📭</p>
                  <p className="text-white/50 text-sm font-semibold">No leads yet</p>
                  <p className="text-white/30 text-xs mt-1 text-center">When someone fills out your contact form, they&apos;ll appear here.</p>
                </div>
              ) : (
                <div className="flex flex-col flex-1">
                  {(() => {
                    const lead = leads[0];
                    const contactEmail = lead.email || (lead.contact?.includes("@") ? lead.contact : null);
                    const contactPhone = lead.phone || (!lead.contact?.includes("@") ? lead.contact : null);
                    const statusColors: Record<string, string> = {
                      new: "bg-[#f59e0b]/10 text-[#f59e0b] border-[#f59e0b]/20",
                      contacted: "bg-blue-500/10 text-blue-400 border-blue-500/20",
                      done: "bg-green-500/10 text-green-400 border-green-500/20",
                    };
                    return (
                      <div className={`rounded-xl border bg-[#0b1220] mb-3 ${lead.status === "new" ? "border-[#f59e0b]/20" : "border-white/[0.06]"}`}>
                        <div className="flex items-center gap-3 p-4">
                          <div className="w-9 h-9 rounded-full bg-white/5 flex items-center justify-center text-sm font-bold text-white/60 flex-none">
                            {lead.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-sm text-white truncate">{lead.name}</p>
                            <p className="text-white/40 text-xs truncate">{contactEmail || contactPhone || lead.contact}</p>
                          </div>
                          <span className={`text-xs font-bold px-2.5 py-1 rounded-full border flex-none ${statusColors[lead.status || "new"]}`}>
                            {lead.status === "new" ? "New" : lead.status === "contacted" ? "Contacted" : "Done"}
                          </span>
                          <span className="text-white/25 text-xs flex-none">
                            {new Date(lead.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          </span>
                        </div>
                        <div className="px-4 pb-4 border-t border-white/[0.06] pt-3 space-y-3">
                          <p className="text-white/60 text-sm leading-relaxed">{lead.message}</p>
                          <div className="flex gap-2">
                            {contactEmail && (
                              <a href={`mailto:${contactEmail}?subject=Re: Your inquiry&body=Hi ${lead.name},%0D%0A%0D%0AThank you for reaching out!`}
                                className="text-xs font-bold px-3 py-2 rounded-lg bg-[#f59e0b] text-[#0b1220] hover:bg-[#fbbf24] transition-colors">
                                ✉ Reply
                              </a>
                            )}
                            {contactPhone && (
                              <a href={`tel:${contactPhone}`}
                                className="text-xs font-bold px-3 py-2 rounded-lg border border-white/10 hover:border-white/25 transition-colors">
                                📞 Call
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  <Link href={`/leads?site=${siteId}`}
                    className="mt-auto flex items-center justify-center w-full py-3 rounded-xl bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] text-sm font-bold transition-colors">
                    See all leads →
                  </Link>
                </div>
              )}
            </div>

            {/* GOOGLE ADS */}
            {(() => {
              // Support both new format (campaigns[]) and legacy format (ads[])
              const campaigns: Campaign[] = generatedAds?.campaigns || (generatedAds?.ads ? [{ id: "legacy", ads: generatedAds.ads, focusService: generatedAds.focusService || "all", dailyBudget: generatedAds.dailyBudget || 20, paused: generatedAds.paused }] : []);
              const isActuallyRunning = campaigns.some(c => !c.paused);
              const activeCampaign = campaigns.find(c => !c.paused) || campaigns[0] || null;
              const firstAd = activeCampaign?.ads?.[0] || null;
              const totalBudget = campaigns.filter(c => !c.paused).reduce((sum, c) => sum + (c.dailyBudget || 0), 0);

              return (
                <div className="card rounded-2xl p-6 flex flex-col">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-widest text-[#f59e0b] mb-1">Google Ads</div>
                      <h2 className="text-lg font-bold text-white">
                        {isActuallyRunning ? "Your live ad" : activeCampaign ? "Ad paused" : "AI-generated ads"}
                      </h2>
                    </div>
                    {isActuallyRunning && (
                      <div className="flex items-center gap-1.5 bg-green-500/10 border border-green-500/20 rounded-full px-3 py-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse flex-none" />
                        <span className="text-green-400 text-xs font-bold">Running</span>
                      </div>
                    )}
                  </div>

                  {!activeCampaign ? (
                    <div className="flex-1 flex flex-col justify-between">
                      <div className="space-y-3 mb-5">
                        {[
                          { emoji: "🎯", text: "Targets people searching for your exact services" },
                          { emoji: "🤖", text: "AI writes and tests the ads automatically" },
                          { emoji: "📈", text: "Only pay when someone clicks your ad" },
                        ].map(({ emoji, text }) => (
                          <div key={text} className="flex items-center gap-3">
                            <span className="text-lg flex-none">{emoji}</span>
                            <p className="text-sm text-white/50">{text}</p>
                          </div>
                        ))}
                      </div>
                      <Link href={`/ads?site=${siteId}`}
                        className="flex items-center justify-center w-full py-3 rounded-xl bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] text-sm font-bold transition-colors">
                        Manage Google Ads →
                      </Link>
                    </div>
                  ) : (
                    <div className="flex flex-col flex-1 gap-3">
                      {/* Budget pill */}
                      <div className="flex items-center gap-2 text-sm text-white/50">
                        <span className="font-mono text-white font-bold">${totalBudget}/day</span>
                        <span className="text-white/20">·</span>
                        <span>{activeCampaign.focusService === "all" ? "All services" : activeCampaign.focusService}</span>
                        {activeCampaign.startedAt && (
                          <span className="ml-auto text-xs text-white/30">
                            since {new Date(activeCampaign.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          </span>
                        )}
                      </div>

                      {/* Stats row */}
                      {adsTotals && (adsTotals.clicks > 0 || adsTotals.costUsd > 0) && (
                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] px-4 py-3 text-center">
                            <p className="text-xl font-extrabold text-white">{adsTotals.clicks}</p>
                            <p className="text-xs text-white/35 mt-0.5">Clicks (30d)</p>
                          </div>
                          <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] px-4 py-3 text-center">
                            <p className="text-xl font-extrabold text-white">${adsTotals.costUsd.toFixed(2)}</p>
                            <p className="text-xs text-white/35 mt-0.5">Spent (30d)</p>
                          </div>
                        </div>
                      )}

                      {/* Google ad preview */}
                      {firstAd && (
                        <div className="rounded-xl bg-white p-4 shadow-sm flex-1">
                          {/* Ad label */}
                          <div className="flex items-center gap-1.5 mb-2">
                            <span className="text-[10px] font-bold border border-[#006621] text-[#006621] rounded px-1 leading-tight">Ad</span>
                            <span className="text-[#006621] text-xs truncate">{site?.custom_domain || `pietpilot.com/${site?.slug || ""}`}</span>
                          </div>
                          {/* Headlines */}
                          <p className="text-[#1a0dab] text-base font-normal leading-snug mb-1 line-clamp-2">
                            {firstAd.headlines.join(" | ")}
                          </p>
                          {/* Description */}
                          <p className="text-[#545454] text-sm leading-snug line-clamp-2">
                            {firstAd.descriptions[0]}
                          </p>
                        </div>
                      )}

                      <Link href={`/ads?site=${siteId}`}
                        className="flex items-center justify-center w-full py-2.5 rounded-xl border border-white/10 hover:border-white/20 text-white/60 hover:text-white text-sm font-medium transition-colors">
                        Manage ads →
                      </Link>
                    </div>
                  )}
                </div>
              );
            })()}

            </div> {/* end grid */}

            {/* SUPPORT */}
            <div className="card rounded-2xl p-7">
              <div className="text-xs font-bold uppercase tracking-widest text-[#f59e0b] mb-3">Support</div>
              <h3 className="text-lg font-bold text-white mb-2">We've got you</h3>
              <p className="text-white/45 text-sm leading-relaxed mb-4">
                Questions or want to change something on your site? Just reach out.
              </p>
              <a href={`/contact?from=dashboard&site=${siteId}`} className="text-[#f59e0b] text-sm font-semibold hover:text-[#fbbf24] transition-colors">
                Contact us →
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
