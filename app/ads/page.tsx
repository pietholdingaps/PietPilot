"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseClient } from "@/lib/supabase/client";
import AdsHealthBanner from "@/app/components/AdsHealthBanner";

type Campaign = {
  id: string;
  ads: { headlines: string[]; descriptions: string[] }[];
  keywords?: string[];
  focusService: string;
  dailyBudget: number;
  paused: boolean;
  startedAt: string;
  googleCampaignId?: string;
  googleAdGroupId?: string;
  googleBudgetId?: string;
  googleLinked?: boolean;
};

type CampaignStats = {
  clicks: number;
  impressions: number;
  costUsd: number;
  conversions: number;
};

type ReviewStatus = "approved" | "in_review" | "disapproved";

export default function AdsPage() {
  return <Suspense fallback={null}><AdsInner /></Suspense>;
}

function AdsInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const siteId = searchParams.get("site");
  const [services, setServices] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [view, setView] = useState<"connect" | "dashboard" | "setup">("connect");
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleCustomerId, setGoogleCustomerId] = useState("");
  const [customerIdInput, setCustomerIdInput] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [connectStep, setConnectStep] = useState(1);
  const [statsMap, setStatsMap] = useState<Record<string, CampaignStats>>({});
  const [totals, setTotals] = useState({ clicks: 0, costUsd: 0, conversions: 0 });
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [siteUrl, setSiteUrl] = useState("");
  const [reviewStatusMap, setReviewStatusMap] = useState<Record<string, ReviewStatus>>({});
  const [showInviteConfirm, setShowInviteConfirm] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [showManualSetup, setShowManualSetup] = useState(false);
  const [accountConfirmed, setAccountConfirmed] = useState(false);
  const stepParam = searchParams.get("step");
  const [connectScreen, setConnectScreen] = useState<1 | 2 | 3 | 4>(
    stepParam === "2" ? 2 : stepParam === "3" ? 3 : stepParam === "4" ? 4 : 1
  );

  useEffect(() => {
    if (stepParam === "2") setConnectScreen(2);
    else if (stepParam === "3") setConnectScreen(3);
    else if (stepParam === "4") setConnectScreen(4);
  }, [stepParam]);

  // Setup
  const [step, setStep] = useState(1);
  const [budget, setBudget] = useState(30);
  const [starting, setStarting] = useState(false);

  // Edit modal
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBudget, setEditBudget] = useState(20);

  useEffect(() => {
    if (!siteId) {
      void createSupabaseClient().auth.getUser().then((res: { data: { user: unknown } }) => {
        if (!res.data.user) router.push("/login?next=/ads");
        else router.push("/dashboard");
      });
      return;
    }
    fetch(`/api/dashboard?site=${siteId}`)
      .then(r => r.json())
      .then(d => {
        setServices(d.site?.generated_copy?.services || []);
        const slug = d.site?.slug;
        const customDomain = d.site?.custom_domain;
        setSiteUrl(customDomain ? `https://${customDomain}` : slug ? `https://pietpilot.com/${slug}` : `https://pietpilot.com/site/${siteId}`);
        const connected = d.site?.google_ads_connected || !!(d.site?.google_ads_customer_id);
        const data = d.site?.generated_ads;
        // Support both old format (single) and new format (campaigns array)
        if (data?.campaigns) {
          setCampaigns(data.campaigns);
        } else if (data?.ads?.length) {
          // Migrate old format
          setCampaigns([{
            id: "legacy",
            ads: data.ads,
            keywords: data.keywords,
            focusService: data.focusService || "all",
            dailyBudget: data.dailyBudget || 20,
            paused: data.paused || false,
            startedAt: data.startedAt || new Date().toISOString(),
          }]);
        }
        // Handle OAuth callback params
        const oauthConnected = searchParams.get("connected");
        const oauthCustomerId = searchParams.get("customerId");
        const oauthErr = searchParams.get("error");

        if (oauthErr === "no_account") {
          setOauthError("No Google Ads account found. Please create one first.");
        } else if (oauthErr) {
          setOauthError("Could not connect Google Ads. Please try again or use manual setup.");
        }

        // If OAuth just connected, use those values
        const finalConnected = connected || (oauthConnected === "true" && !!oauthCustomerId);
        const finalCustomerId = d.site?.google_ads_customer_id || (oauthConnected === "true" ? oauthCustomerId : "") || "";

        setGoogleConnected(finalConnected);
        setGoogleCustomerId(finalCustomerId);
        setCustomerIdInput(finalCustomerId);

        if (oauthConnected === "true" && oauthCustomerId) {
          setConnectScreen(4);
          setView("connect");
          // Clean the URL so reloads don't re-trigger screen 4
          router.replace(`/ads?site=${siteId}`);
        } else {
          setView(finalConnected ? "dashboard" : "connect");
        }
        setLoading(false);
        // Fetch real stats + review status if connected
        if (finalConnected) {
          fetch(`/api/ads-stats?site=${siteId}`)
            .then(r => r.json())
            .then(s => {
              if (s.stats) setStatsMap(s.stats);
              if (s.totals) setTotals(s.totals);
            })
            .catch(() => {});
          fetch(`/api/ads-review-status?siteId=${siteId}`)
            .then(r => r.json())
            .then(s => { if (s.statusMap) setReviewStatusMap(s.statusMap); })
            .catch(() => {});
        }
      });
  }, [siteId]);

  async function handleConnect() {
    const clean = customerIdInput.replace(/[-\s]/g, "");
    if (clean.length !== 10) { setConnectError("A Google Ads Customer ID is 10 digits — e.g. 123-456-7890"); return; }
    setConnecting(true); setConnectError("");

    // Save Customer ID to DB
    await fetch("/api/dashboard/edit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, googleAdsCustomerId: clean, googleAdsConnected: true }),
    });

    // Send MCC manager invite automatically
    fetch("/api/send-mcc-invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId: clean }),
    }).then(r => r.json()).then(j => console.log("MCC invite result:", j)).catch(e => console.error("MCC invite failed:", e));

    setGoogleConnected(true);
    setGoogleCustomerId(clean);
    setShowInviteConfirm(true);
    setConnecting(false);
  }

  async function handleDisconnect() {
    await fetch("/api/dashboard/edit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, googleAdsCustomerId: null, googleAdsConnected: false }),
    });
    setGoogleConnected(false);
    setGoogleCustomerId("");
    setCustomerIdInput("");
    setConnectScreen(1);
    setView("connect");
  }

  async function handleStart() {
    setStarting(true);
    setGoogleError(null);
    const res = await fetch("/api/generate-ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, focusService: "all", dailyBudget: budget }),
    });
    const data = await res.json();
    if (res.ok && data.campaigns) {
      setCampaigns(data.campaigns);
      if (data.googleError) setGoogleError(data.googleError);
      setView("dashboard");
      // Refresh stats
      fetch(`/api/ads-stats?site=${siteId}`)
        .then(r => r.json())
        .then(s => { if (s.stats) setStatsMap(s.stats); if (s.totals) setTotals(s.totals); })
        .catch(() => {});
    }
    setStarting(false);
  }

  async function toggleCampaign(id: string, currentPaused: boolean) {
    setCampaigns(prev => prev.map(c => c.id === id ? { ...c, paused: !currentPaused } : c));
    await fetch("/api/update-ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, campaignId: id, paused: !currentPaused }),
    });
  }

  async function deleteCampaign(id: string) {
    setCampaigns(prev => prev.filter(c => c.id !== id));
    await fetch("/api/update-ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, campaignId: id, deleteCampaign: true }),
    });
  }

  async function saveBudget(id: string) {
    setCampaigns(prev => prev.map(c => c.id === id ? { ...c, dailyBudget: editBudget } : c));
    setEditingId(null);
    await fetch("/api/update-ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, campaignId: id, dailyBudget: editBudget }),
    });
  }

  const activeCampaigns = campaigns.filter(c => !c.paused);
  const totalDaily = activeCampaigns.reduce((sum, c) => sum + c.dailyBudget, 0);

  if (loading) return (
    <div className="min-h-screen bg-[#0b1220] flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-white/20 border-t-[#f59e0b] rounded-full animate-spin" />
    </div>
  );

  // ── CONNECT GOOGLE ADS ──────────────────────────────────────────────────
  if (view === "connect") {
    return (
      <div className="min-h-screen bg-[#0b1220] text-[#eef1f6] flex flex-col">
        <div className="border-b border-white/[0.06]">
          <div className="max-w-2xl mx-auto px-6 h-16 flex items-center justify-between">
            <img src="/logo.png" alt="PietPilot" className="h-36" />
            <Link href={`/dashboard?site=${siteId}`} className="text-white/30 text-sm hover:text-white transition-colors">← Dashboard</Link>
          </div>
        </div>

        <div className="flex-1 flex flex-col max-w-lg mx-auto w-full px-6 py-12">

          {/* ── Invite confirmation screen (after OAuth or manual connect) */}
          {showInviteConfirm && (
            <div className="flex flex-col flex-1 items-center justify-center text-center">
              <div className="text-6xl mb-6">📬</div>
              <h1 className="text-3xl font-extrabold mb-3">Check your email</h1>
              <p className="text-white/40 text-base mb-8 max-w-sm">We&apos;ve sent an invitation to the Gmail account you used for Google Ads. Open it and click <strong className="text-white">Accept</strong> to give PietPilot access.</p>

              <div className="w-full rounded-2xl border border-white/[0.07] bg-white/[0.02] p-6 mb-8 space-y-4 text-left">
                <div className="flex gap-4 items-start">
                  <span className="w-7 h-7 rounded-full bg-[#f59e0b]/20 text-[#f59e0b] font-extrabold text-sm flex items-center justify-center flex-none">1</span>
                  <p className="text-white/70 text-sm leading-relaxed">Open your <strong className="text-white">Gmail</strong> and look for an email from Google Ads</p>
                </div>
                <div className="flex gap-4 items-start">
                  <span className="w-7 h-7 rounded-full bg-[#f59e0b]/20 text-[#f59e0b] font-extrabold text-sm flex items-center justify-center flex-none">2</span>
                  <p className="text-white/70 text-sm leading-relaxed">Click <strong className="text-white">&quot;Accept invitation&quot;</strong> in the email</p>
                </div>
                <div className="flex gap-4 items-start">
                  <span className="w-7 h-7 rounded-full bg-[#f59e0b]/20 text-[#f59e0b] font-extrabold text-sm flex items-center justify-center flex-none">3</span>
                  <p className="text-white/70 text-sm leading-relaxed">Come back here and start your first campaign</p>
                </div>
              </div>

              <button onClick={() => { setShowInviteConfirm(false); setView("dashboard"); }}
                className="w-full bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-extrabold text-base py-4 rounded-xl transition-colors">
                I&apos;ve accepted — take me to my dashboard →
              </button>
              <p className="text-white/20 text-xs mt-4">Don&apos;t see the email? Check your spam folder or wait a minute and refresh.</p>
            </div>
          )}

          {/* ── Step-by-step connect screens */}
          {!showInviteConfirm && !showManualSetup && (
            <div className="flex flex-col flex-1">

              {/* Progress bar */}
              <div className="flex gap-2 mb-10">
                {[1, 3, 4].map((n, i) => (
                  <div key={n} className={`h-1 flex-1 rounded-full transition-all duration-300 ${connectScreen >= n ? "bg-[#f59e0b]" : "bg-white/10"}`} />
                ))}
              </div>

              {/* Screen 1 — Create Google Ads account */}
              {connectScreen === 1 && (
                <div className="flex flex-col flex-1">
                  <p className="text-[#f59e0b] text-xs font-bold uppercase tracking-widest mb-5">Step 1 of 3</p>
                  <h1 className="text-3xl font-extrabold mb-3">Create a Google Ads account</h1>
                  <p className="text-white/40 text-base mb-6">If you don&apos;t have one yet, click below to create a free Google Ads account. Already have one? Skip to the next step.</p>
                  <a
                    href={`/ads/google-guide?site=${siteId}`}
                    className="w-full flex items-center justify-center gap-2 bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white font-bold text-base py-4 rounded-xl transition-colors mb-4"
                  >
                    Create Google Ads account ↗
                  </a>
                  <button
                    onClick={() => setConnectScreen(3)}
                    className="w-full bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-extrabold text-base py-4 rounded-xl transition-colors"
                  >
                    I have an account →
                  </button>
                </div>
              )}

              {/* Screen 2 (was 3) — Connect with Google */}
              {connectScreen === 3 && (
                <div className="flex flex-col flex-1">
                  <p className="text-[#f59e0b] text-xs font-bold uppercase tracking-widest mb-5">Step 2 of 3</p>
                  <h1 className="text-3xl font-extrabold mb-3">Connect your account</h1>
                  <p className="text-white/40 text-base mb-8">Sign in with the same Gmail you used for Google Ads. We&apos;ll connect everything automatically — no Customer ID needed.</p>

                  {oauthError && (
                    <div className="mb-6 rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3">
                      <p className="text-red-400 text-sm">{oauthError}</p>
                    </div>
                  )}

                  <a
                    href={`/api/auth/google-ads?site=${siteId}&mode=customer`}
                    className="w-full flex items-center justify-center gap-3 bg-white hover:bg-gray-100 text-gray-900 font-extrabold text-base py-4 rounded-xl transition-colors mb-8"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                    </svg>
                    Connect with Google
                  </a>
                  <button onClick={() => setConnectScreen(1)} className="text-white/25 text-sm hover:text-white/50 transition-colors text-center">← Back</button>
                </div>
              )}

              {/* Screen 4 — Accept invitation email */}
              {connectScreen === 4 && (
                <div className="flex flex-col flex-1 items-center justify-center text-center">
                  <div className="text-6xl mb-6">📬</div>
                  <p className="text-[#f59e0b] text-xs font-bold uppercase tracking-widest mb-5">Step 3 of 3</p>
                  <h1 className="text-3xl font-extrabold mb-3">Accept the invitation email</h1>
                  <p className="text-white/40 text-base mb-8 max-w-sm">Google has sent an invitation to your Gmail. Open it and click <strong className="text-white">Accept invitation</strong> — then you&apos;re ready to run ads.</p>
                  <div className="w-full rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 mb-8 text-left space-y-4">
                    {[
                      "Open your Gmail",
                      <>Look for an email from <strong className="text-white">Google Ads</strong></>,
                      <>Click <strong className="text-white">Accept invitation</strong></>,
                    ].map((t, i) => (
                      <div key={i} className="flex gap-3 items-center">
                        <span className="w-6 h-6 rounded-full bg-[#f59e0b] text-[#0b1220] text-xs font-black flex items-center justify-center flex-none">{i + 1}</span>
                        <p className="text-white/60 text-sm">{t}</p>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => { setGoogleConnected(true); setView("dashboard"); }}
                    className="w-full bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-extrabold text-base py-4 rounded-xl transition-colors"
                  >
                    I&apos;ve accepted — take me to my ads →
                  </button>
                  <p className="text-white/20 text-xs mt-4">Don&apos;t see the email? Check your spam, wait a minute, or it may already be accepted if you&apos;ve connected before.</p>
                </div>
              )}

              {connectScreen < 4 && (
                <button onClick={() => setShowManualSetup(true)} className="text-white/20 text-xs hover:text-white/40 transition-colors text-center mt-6">
                  Enter Customer ID manually →
                </button>
              )}
            </div>
          )}

          {/* ── Manual Customer ID entry (fallback) */}
          {!showInviteConfirm && showManualSetup && (
            <div className="flex flex-col flex-1">
              <button onClick={() => setShowManualSetup(false)} className="text-white/30 text-sm hover:text-white transition-colors mb-8 text-left">← Back</button>
              <h1 className="text-3xl font-extrabold mb-3">Enter your Customer ID</h1>
              <p className="text-white/40 text-base mb-8">Your 10-digit Customer ID is in the top right corner of your Google Ads dashboard (looks like <span className="font-mono text-white">123-456-7890</span>).</p>

              {/* Visual mockup */}
              <div className="mt-2 rounded-xl border border-white/10 bg-[#080e1a] p-4 mb-6">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-sm bg-[#4285f4] flex items-center justify-center">
                      <span className="text-white text-xs font-bold">G</span>
                    </div>
                    <span className="text-white/50 text-xs">Google Ads</span>
                    </div>
                    <div className="text-right border-2 border-[#f59e0b] rounded-lg px-3 py-1.5">
                      <p className="text-white text-xs font-semibold">Your Name</p>
                      <p className="text-[#f59e0b] text-xs font-mono font-bold">123-456-7890</p>
                    </div>
                  </div>
                  <p className="text-[#f59e0b] text-xs text-right">👆 Your Customer ID is here</p>
              </div>

              <div className="space-y-3 mb-4">
                <input
                  type="text"
                  value={customerIdInput}
                  onChange={e => setCustomerIdInput(e.target.value)}
                  placeholder="123-456-7890"
                  className="w-full bg-[#080e1a] border border-white/10 rounded-xl px-4 py-4 text-xl font-mono text-white focus:outline-none focus:border-[#f59e0b]/50 placeholder:text-white/20 tracking-widest text-center"
                />
                {connectError && <p className="text-red-400 text-sm text-center">{connectError}</p>}
                <button onClick={handleConnect} disabled={connecting || !customerIdInput.trim()}
                  className="w-full bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-extrabold text-base py-4 rounded-xl transition-colors disabled:opacity-50">
                  {connecting ? "Connecting…" : "Connect my account →"}
                </button>
                <p className="text-white/20 text-xs text-center">We use this to create campaigns on your behalf. You keep full control of your billing.</p>
              </div>

              <button onClick={() => setShowManualSetup(false)} className="text-white/25 text-sm hover:text-white transition-colors text-center block">← Back</button>
            </div>
          )}

        </div>
      </div>
    );
  }

  // ── SETUP FLOW ───────────────────────────────────────────────────────────
  if (view === "setup") {
    return (
      <div className="min-h-screen bg-[#0b1220] text-[#eef1f6] flex flex-col">
        <div className="border-b border-white/[0.06]">
          <div className="max-w-2xl mx-auto px-6 h-16 flex items-center justify-between">
            <img src="/logo.png" alt="PietPilot" className="h-36" />
            <button onClick={() => setView("dashboard")} className="text-white/30 text-sm hover:text-white transition-colors">← Back</button>
          </div>
        </div>
        <div className="h-1 bg-white/5">
          <div className="h-1 bg-[#f59e0b] transition-all duration-500" style={{ width: `${(step / 2) * 100}%` }} />
        </div>

        <div className="flex-1 flex flex-col max-w-2xl mx-auto w-full px-6 py-12">

          {step === 1 && (
            <div className="flex flex-col flex-1">
              <p className="text-[#f59e0b] text-xs font-bold uppercase tracking-widest mb-3">Step 1 of 2</p>
              <h1 className="text-2xl font-extrabold leading-tight mb-2">How much per day?</h1>
              <p className="text-white/40 text-sm mb-6">We&apos;ll run ads targeting people searching for your services in your area. You pay Google directly for the clicks.</p>
              <div className="grid grid-cols-2 gap-3 mb-4">
                {[
                  { amount: 30, emoji: "🌱", label: "Getting started", sub: "~$912/mo" },
                  { amount: 50, emoji: "📈", label: "Steady growth", sub: "~$1,520/mo" },
                  { amount: 75, emoji: "🚀", label: "Active growth", sub: "~$2,280/mo" },
                  { amount: 100, emoji: "⚡", label: "Full speed", sub: "~$3,040/mo" },
                ].map(({ amount, emoji, label, sub }) => (
                  <button key={amount} onClick={() => { setBudget(amount); setStep(2); }}
                    className={`p-4 rounded-xl border text-left transition-all ${budget === amount ? "border-[#f59e0b] bg-[#f59e0b]/5" : "border-white/10 bg-white/[0.02] hover:border-[#f59e0b]/40"}`}>
                    <p className="text-2xl mb-2">{emoji}</p>
                    <p className="text-xl font-extrabold text-white mb-0.5">${amount}<span className="text-xs font-normal text-white/30">/day</span></p>
                    <p className="text-sm font-semibold text-white/70 mb-0.5">{label}</p>
                    <p className="text-xs text-white/30">{sub}</p>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 bg-white/[0.02] border border-white/10 rounded-xl px-4 py-3 focus-within:border-[#f59e0b]/50 transition-colors mb-4">
                <span className="text-white/40 text-sm">$</span>
                <input type="number" min={5} placeholder="Custom amount"
                  className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/20"
                  onChange={e => { const v = Number(e.target.value); if (v >= 5) setBudget(v); }} />
                <span className="text-white/40 text-sm">/day</span>
                <button type="button" onClick={() => setStep(2)}
                  className="bg-[#f59e0b] text-[#0b1220] font-bold text-xs px-3 py-1.5 rounded-lg">Use →</button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col flex-1">
              <p className="text-[#f59e0b] text-xs font-bold uppercase tracking-widest mb-3">Step 2 of 2</p>
              <h1 className="text-2xl font-extrabold leading-tight mb-2">Ready to launch!</h1>
              <p className="text-white/40 text-sm mb-6">We&apos;ll create a campaign targeting people searching for your services in your area. Pause or delete it anytime from your dashboard.</p>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-5 mb-6">
                <div className="flex justify-between items-center py-3">
                  <p className="text-white/40 text-sm">Daily budget</p>
                  <p className="font-bold text-sm">${budget}/day</p>
                </div>
              </div>
              <button onClick={handleStart} disabled={starting}
                className="w-full bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-extrabold text-base py-4 rounded-xl transition-colors disabled:opacity-50 mb-3">
                {starting ? "Setting up…" : "Start this campaign →"}
              </button>
              <button onClick={() => setStep(1)} className="text-white/25 text-sm hover:text-white transition-colors text-center block">← Back</button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── DASHBOARD ────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#0b1220] text-[#eef1f6]">
      <div className="border-b border-white/[0.06]">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center justify-between">
          <img src="/logo.png" alt="PietPilot" className="h-36" />
          <Link href={`/dashboard?site=${siteId}`} className="text-white/30 text-sm hover:text-white transition-colors">← Dashboard</Link>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-10 space-y-5">

        {/* Header */}
        {googleError && (
          <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 text-sm text-red-400">
            <strong>Campaign created but not linked to Google Ads:</strong> {googleError.includes("OAUTH_TOKEN_INVALID") || googleError.includes("UNAUTHENTICATED") ? "Authentication error — please reconnect your Google account." : "MCC may not be linked yet. Make sure you accepted PietPilot as manager in your Google Ads account."}
          </div>
        )}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold">Google Ads</h1>
          {campaigns.length === 0 && (
            <button onClick={() => { setStep(1); setBudget(30); setView("setup"); }}
              className="bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-bold text-sm px-5 py-2.5 rounded-xl transition-colors">
              + New campaign
            </button>
          )}
        </div>

        <AdsHealthBanner siteId={siteId} />

        {/* Overview card — always visible */}
        {(
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-7">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-base font-bold">Overview — all campaigns</h2>
              <span className="text-xs text-white/30 bg-white/5 px-3 py-1 rounded-full">Last 30 days</span>
            </div>

            {/* Spend summary */}
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="rounded-xl bg-[#080e1a] border border-white/[0.05] p-4 text-center">
                <p className="text-2xl font-extrabold text-[#f59e0b] mb-0.5">${totalDaily}/day</p>
                <p className="text-xs text-white/30">Daily budget</p>
              </div>
              <div className="rounded-xl bg-[#080e1a] border border-white/[0.05] p-4 text-center">
                <p className="text-2xl font-extrabold text-white/70 mb-0.5">~${Math.round(totalDaily * 30.4)}/mo</p>
                <p className="text-xs text-white/30">Est. monthly spend</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 mb-6">
              <div className="rounded-xl bg-[#080e1a] border border-white/[0.05] p-4 text-center">
                <p className="text-2xl font-extrabold text-white mb-0.5">${totals.costUsd.toFixed(2)}</p>
                <p className="text-xs text-white/30">Total spent ever</p>
              </div>
              <div className="rounded-xl bg-[#080e1a] border border-white/[0.05] p-4 text-center">
                <p className="text-2xl font-extrabold text-white mb-0.5">{activeCampaigns.length}</p>
                <p className="text-xs text-white/30">Active campaigns</p>
              </div>
            </div>

            {/* Performance stats */}
            <div className="grid grid-cols-3 gap-3 mb-6">
              {[
                { label: "Total clicks", value: totals.clicks.toString() },
                { label: "Total conversions", value: totals.conversions.toString() },
                { label: "Total spent", value: `$${totals.costUsd.toFixed(2)}` },
              ].map(({ label, value }) => (
                <div key={label} className="rounded-xl bg-[#080e1a] border border-white/[0.05] p-4 text-center">
                  <p className="text-2xl font-extrabold text-white mb-0.5">{value}</p>
                  <p className="text-xs text-white/30">{label}</p>
                </div>
              ))}
            </div>

            {/* Clicks chart — only shown when real data exists */}
            {totals.clicks > 0 ? (
              <div>
                <p className="text-xs text-white/20 mb-3">Clicks (last 30 days)</p>
                <div className="h-24 flex items-end gap-1">
                  {Array.from({ length: 30 }).map((_, i) => (
                    <div key={i} className="flex-1 rounded-t-sm bg-white/[0.06]" style={{ height: "10%" }} />
                  ))}
                </div>
                <div className="flex justify-between text-xs text-white/15 mt-1.5">
                  <span>30 days ago</span>
                  <span>Today</span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5 text-center">
                <p className="text-white/25 text-sm">Click data will appear here once your campaign has been running for a few days.</p>
              </div>
            )}
          </div>
        )}

        {/* No campaigns */}
        {campaigns.length === 0 && (
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-12 text-center">
            <p className="text-5xl mb-5">📢</p>
            <h2 className="text-xl font-bold mb-2">No campaigns yet</h2>
            <p className="text-white/40 text-sm mb-8 max-w-xs mx-auto">Start your first campaign and get more customers finding you on Google.</p>
            <button onClick={() => { setStep(1); setBudget(30); setView("setup"); }}
              className="bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-bold px-8 py-3.5 rounded-xl transition-colors">
              Create my first campaign →
            </button>
          </div>
        )}

        {/* Campaign cards */}
        {campaigns.map(camp => (
          <div key={camp.id} className={`rounded-2xl border bg-white/[0.02] p-6 transition-opacity ${camp.paused ? "opacity-60 border-white/[0.05]" : "border-white/[0.07]"}`}>
            <div className="flex items-start justify-between mb-5">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className={`w-2.5 h-2.5 rounded-full flex-none ${camp.paused ? "bg-white/20" : "bg-green-400 animate-pulse"}`} />
                  <h2 className="font-extrabold text-lg">{camp.focusService === "all" ? "All services" : camp.focusService}</h2>
                </div>
                <p className="text-white/40 text-sm ml-4">
                  {camp.paused ? "Paused · $0/day" : `Running · $${camp.dailyBudget}/day`}
                  {camp.googleLinked && <span className="ml-2 text-xs text-green-400/70">· Google linked</span>}
                  {!camp.googleLinked && <span className="ml-2 text-xs text-yellow-500/70">· Google not linked</span>}
                </p>
                {/* Review status badge */}
                {camp.googleLinked && camp.googleCampaignId && (() => {
                  const status = reviewStatusMap[camp.googleCampaignId];
                  if (!status) return null;
                  if (status === "approved") return (
                    <span className="inline-flex items-center gap-1.5 mt-1 text-xs font-semibold text-green-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-400 inline-block" />
                      Approved by Google · Showing to people now
                    </span>
                  );
                  if (status === "in_review") return (
                    <span className="inline-flex items-center gap-1.5 mt-1 text-xs font-semibold text-yellow-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 inline-block animate-pulse" />
                      Under review by Google · Usually 1–24 hours
                    </span>
                  );
                  if (status === "disapproved") return (
                    <span className="inline-flex items-center gap-1.5 mt-1 text-xs font-semibold text-red-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-400 inline-block" />
                      Disapproved by Google — contact support
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center gap-2 flex-none ml-4">
                {/* Toggle */}
                <button onClick={() => toggleCampaign(camp.id, camp.paused)}
                  className={`relative w-12 h-7 rounded-full transition-colors duration-300 ${camp.paused ? "bg-white/10" : "bg-[#f59e0b]"}`}>
                  <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all duration-300 ${camp.paused ? "left-0.5" : "left-5"}`} />
                </button>
              </div>
            </div>

            {/* Stats */}
            {(() => {
              const s = statsMap[camp.id];
              const cpc = s && s.clicks > 0 ? (s.costUsd / s.clicks).toFixed(2) : "0.00";
              return (
                <div className="grid grid-cols-3 gap-2 mb-4">
                  {[
                    { label: "Clicks", value: s ? s.clicks.toString() : "—" },
                    { label: "Conversions", value: s ? s.conversions.toString() : "—" },
                    { label: "Cost/click", value: s ? `$${cpc}` : "—" },
                  ].map(({ label, value }) => (
                    <div key={label} className="rounded-xl bg-[#080e1a] border border-white/[0.05] p-3 text-center">
                      <p className="text-xl font-extrabold text-white">{value}</p>
                      <p className="text-xs text-white/30 mt-0.5">{label}</p>
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* Ad preview */}
            {camp.ads[0] && (
              <div className="rounded-xl bg-[#080e1a] border border-white/[0.05] p-4 mb-4">
                <p className="text-[10px] text-green-400/60 mb-1">Ad preview</p>
                <div className="flex flex-wrap gap-x-1">
                  {camp.ads[0].headlines.map((h, j) => (
                    <span key={j} className="text-[#4285f4] text-sm font-semibold">
                      {h}{j < camp.ads[0].headlines.length - 1 && <span className="text-white/20 mx-1">|</span>}
                    </span>
                  ))}
                </div>
                <p className="text-white/40 text-xs mt-1">{camp.ads[0].descriptions[0]}</p>
              </div>
            )}

            {/* Edit budget */}
            {editingId === camp.id ? (
              <div className="flex items-center gap-2 mb-3">
                <span className="text-white/40 text-sm">$</span>
                <input type="number" min={5} defaultValue={camp.dailyBudget}
                  className="flex-1 bg-[#080e1a] border border-[#f59e0b]/50 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  onChange={e => setEditBudget(Number(e.target.value))} autoFocus />
                <span className="text-white/40 text-sm">/day</span>
                <button onClick={() => saveBudget(camp.id)}
                  className="bg-[#f59e0b] text-[#0b1220] font-bold text-xs px-4 py-2 rounded-lg">Save</button>
                <button onClick={() => setEditingId(null)} className="text-white/30 text-xs hover:text-white">Cancel</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button onClick={() => { setEditingId(camp.id); setEditBudget(camp.dailyBudget); }}
                  className="flex-1 text-sm font-semibold py-2.5 rounded-xl border border-white/10 hover:border-white/25 transition-colors text-white/60">
                  Edit budget
                </button>
                <button onClick={() => deleteCampaign(camp.id)}
                  className="text-sm font-semibold py-2.5 px-5 rounded-xl border border-white/10 hover:border-red-500/30 hover:text-red-400 transition-colors text-white/30">
                  Delete
                </button>
              </div>
            )}
          </div>
        ))}

        {/* How it works */}
        {/* Google Account — always visible */}
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold">Google Ads account</h2>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-400" />
              <span className="text-xs text-green-400 font-semibold">Connected</span>
            </div>
          </div>
          <div className="flex items-center justify-between py-3 border-b border-white/[0.05]">
            <p className="text-white/40 text-sm">Customer ID</p>
            <p className="font-mono text-sm font-semibold">
              {googleCustomerId.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3")}
            </p>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={() => setView("connect")}
              className="flex-1 text-sm font-semibold py-2.5 rounded-xl border border-white/10 hover:border-white/25 transition-colors text-white/50">
              Change account
            </button>
            <button onClick={handleDisconnect}
              className="text-sm font-semibold py-2.5 px-5 rounded-xl border border-white/10 hover:border-red-500/30 hover:text-red-400 transition-colors text-white/30">
              Disconnect
            </button>
          </div>
        </div>

        {campaigns.length > 0 && (
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-7">
            <h2 className="text-base font-bold mb-5">What happens after you launch</h2>
            <div className="space-y-4">
              {[
                { icon: "⏳", title: "Google reviews your ads", desc: "Every new ad goes through Google's approval process. This usually takes 1–24 hours, sometimes up to 3 days." },
                { icon: "✅", title: "Ads go live", desc: "Once approved, your ads start showing to people searching for your services. You'll see clicks and spend appear in your dashboard." },
                { icon: "💡", title: "Budget spent daily", desc: "Google spends up to your daily budget each day. If you set $30/day, you'll spend up to $30 — Google stops showing ads once the budget is used." },
                { icon: "🎛️", title: "You're in control", desc: "Pause or delete any campaign anytime from your dashboard. Changes take effect within a few minutes on Google." },
                { icon: "ℹ️", title: "If you cancel PietPilot", desc: "Your Google Ads account and all campaign history stay yours — they live in your own Google account. PietPilot will stop managing the campaigns, but nothing is deleted. You can continue running them manually through Google Ads." },
              ].map(({ icon, title, desc }) => (
                <div key={title} className="flex gap-4 items-start">
                  <span className="text-xl flex-none mt-0.5">{icon}</span>
                  <div>
                    <p className="text-sm font-semibold text-white/80 mb-0.5">{title}</p>
                    <p className="text-white/40 text-sm leading-relaxed">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
