"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";

function Step({ n, text, highlight, onCopy, copied }: { n: number; text: string; highlight?: string; onCopy?: () => void; copied: boolean }) {
  return (
    <div className="flex gap-3 items-start">
      <span className="w-7 h-7 rounded-full bg-[#f59e0b] text-[#0b1220] text-xs font-black flex items-center justify-center flex-none mt-0.5">{n}</span>
      <div className="flex-1 pt-1">
        <p className="text-sm text-white/70">{text}</p>
        {highlight && onCopy && (
          <div className="mt-2 flex items-center gap-2 bg-[#080e1a] rounded-lg px-3 py-2 w-fit border border-white/10">
            <span className="font-mono text-[#f59e0b] font-bold text-sm">{highlight}</span>
            <button type="button" onClick={onCopy}
              className="text-[10px] text-white/30 hover:text-white transition-colors px-2 py-0.5 rounded border border-white/10 hover:border-white/30 ml-2">
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function DomainPage() {
  return (
    <Suspense fallback={null}>
      <DomainInner />
    </Suspense>
  );
}

function DomainInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const siteId = searchParams.get("site");

  const [currentDomain, setCurrentDomain] = useState<string | null>(null);
  const [domainInput, setDomainInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [dnsInfo, setDnsInfo] = useState<{ isApex: boolean; cname: string; aRecord: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [provider, setProvider] = useState<"namecheap" | "godaddy" | "other" | null>("namecheap");
  const [domainStatus, setDomainStatus] = useState<"pending" | "checking" | "connected">("pending");
  const [checkError, setCheckError] = useState("");

  useEffect(() => {
    if (!siteId) return;
    fetch(`/api/dashboard?site=${siteId}`)
      .then((r) => r.json())
      .then((d) => {
        const domain = d.site?.custom_domain || null;
        setCurrentDomain(domain);
        if (domain) setDnsInfo({ isApex: !domain.startsWith("www."), cname: "cname.vercel-dns.com", aRecord: "76.76.21.21" });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [siteId]);

  async function handleCheckDns() {
    if (!currentDomain) return;
    setDomainStatus("checking");
    setCheckError("");
    try {
      const res = await fetch(`/api/check-domain?domain=${encodeURIComponent(currentDomain)}`);
      const data = await res.json();
      if (data.connected) {
        setDomainStatus("connected");
      } else {
        setDomainStatus("pending");
        setCheckError("DNS not yet propagated — usually takes 10–30 minutes. Try again shortly.");
      }
    } catch {
      setDomainStatus("pending");
      setCheckError("Could not check DNS. Try again.");
    }
  }

  async function handleConnect() {
    const raw = domainInput.trim().toLowerCase().replace(/^https?:\/\//, "");
    if (!raw) return;
    setConnecting(true);
    setError("");
    try {
      const isApex = !raw.startsWith("www.");
      const cname = "cname.vercel-dns.com";
      const aRecord = "76.76.21.21";
      const res = await fetch("/api/dashboard/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId, custom_domain: raw }),
      });
      if (!res.ok) throw new Error("Could not save domain");
      setCurrentDomain(raw);
      setDnsInfo({ isApex, cname, aRecord });
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setConnecting(false);
    }
  }

  async function handleRemove() {
    setRemoving(true);
    try {
      await fetch("/api/dashboard/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId, custom_domain: "" }),
      });
      setCurrentDomain(null);
      setDnsInfo(null);
      setDomainInput("");
    } catch {
      /* ignore */
    } finally {
      setRemoving(false);
    }
  }

  function copyValue(val: string) {
    navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b1220] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#f59e0b] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b1220] text-[#eef1f6]">
      <div className="max-w-xl mx-auto px-5 py-12">

        {/* Back link */}
        <Link href={`/dashboard?site=${siteId}`} className="inline-flex items-center gap-1.5 text-white/35 hover:text-white/70 text-sm mb-8 transition-colors">
          ← Back to dashboard
        </Link>

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-extrabold text-white mb-1">Connect your own domain</h1>
          <p className="text-white/45 text-sm">Your site currently lives on pietpilot.com — connect your own domain so customers find you at <em>yourbusiness.com</em> instead.</p>
        </div>

        {!currentDomain ? (
          /* ── Step 1: Enter domain ───────────────────────────────────── */
          <div className="space-y-5">
            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-6 space-y-4">
              <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">Step 1 of 2 — Enter your domain</p>
              <p className="text-white/60 text-sm">Type the domain you own. Use <strong className="text-white">www.yourbusiness.com</strong> (recommended) or just <strong className="text-white">yourbusiness.com</strong>.</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="www.yourbusiness.com"
                  className="flex-1 bg-[#080e1a] border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-[#f59e0b]/50 placeholder:text-white/25"
                  onKeyDown={(e) => e.key === "Enter" && handleConnect()}
                />
                <button
                  type="button"
                  onClick={handleConnect}
                  disabled={connecting || !domainInput.trim()}
                  className="bg-[#f59e0b] text-[#0b1220] font-bold text-sm px-5 py-3 rounded-xl hover:bg-[#fbbf24] disabled:opacity-50 transition-colors flex-none"
                >
                  {connecting ? "Saving…" : "Continue →"}
                </button>
              </div>
              {error && <p className="text-red-400 text-xs">{error}</p>}
            </div>

            <div className="rounded-2xl bg-white/[0.02] border border-white/[0.05] p-5">
              <p className="text-xs font-semibold text-white/30 uppercase tracking-wider mb-3">Don&apos;t have a domain yet?</p>
              <p className="text-white/40 text-sm mb-3">You can buy one for about $12/year. We recommend these providers:</p>
              <div className="flex gap-3 flex-wrap">
                {[
                  { name: "Namecheap", url: "https://namecheap.com" },
                  { name: "GoDaddy", url: "https://godaddy.com" },
                  { name: "Squarespace Domains", url: "https://domains.squarespace.com" },
                ].map((p) => (
                  <a key={p.name} href={p.url} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-[#f59e0b] border border-[#f59e0b]/20 rounded-lg px-3 py-1.5 hover:bg-[#f59e0b]/10 transition-colors">
                    {p.name} ↗
                  </a>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* ── Step 2: DNS instructions ───────────────────────────────── */
          <div className="space-y-5">
            {/* Domain status badge */}
            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-5">
              <div className="flex items-center gap-4">
                {domainStatus === "connected" ? (
                  <div className="w-10 h-10 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 text-lg flex-none">✓</div>
                ) : (
                  <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 text-lg flex-none">⏳</div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white truncate">{currentDomain}</p>
                  {domainStatus === "connected" ? (
                    <p className="text-xs text-emerald-400">Connected — your domain is live ✓</p>
                  ) : domainStatus === "checking" ? (
                    <p className="text-xs text-white/40">Checking DNS…</p>
                  ) : (
                    <p className="text-xs text-amber-400/80">Pending DNS — add the record below, then check</p>
                  )}
                </div>
                <button type="button" onClick={handleRemove} disabled={removing}
                  className="text-xs text-white/25 hover:text-red-400 transition-colors flex-none">
                  {removing ? "Removing…" : "Remove"}
                </button>
              </div>
              {domainStatus !== "connected" && (
                <div className="mt-4 flex items-center gap-3">
                  <button type="button" onClick={handleCheckDns} disabled={domainStatus === "checking"}
                    className="text-sm font-semibold bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-white px-4 py-2 rounded-xl transition-colors disabled:opacity-50">
                    {domainStatus === "checking" ? "Checking…" : "Check connection"}
                  </button>
                  {checkError && <p className="text-xs text-amber-400/80 flex-1">{checkError}</p>}
                </div>
              )}
            </div>

            {/* DNS guide */}
            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-6 space-y-5">
              <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">Step 2 of 2 — Add a DNS record</p>
              <p className="text-white/60 text-sm">Where did you buy <strong className="text-white">{currentDomain}</strong>?</p>

              {/* Provider picker */}
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "namecheap", label: "Namecheap" },
                  { id: "godaddy", label: "GoDaddy" },
                  { id: "other", label: "Other" },
                ].map((p) => (
                  <button key={p.id} type="button"
                    onClick={() => setProvider(p.id as typeof provider)}
                    className={`text-sm px-4 py-2 rounded-xl border font-medium transition-colors ${
                      provider === p.id
                        ? "bg-[#f59e0b] text-[#0b1220] border-[#f59e0b]"
                        : "bg-white/[0.03] text-white/60 border-white/10 hover:border-white/30"
                    }`}>
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Provider-specific steps */}
              {provider && (
                <div className="space-y-4">
                  {provider === "namecheap" && [
                    "Log in to namecheap.com",
                    "Click Dashboard in the top menu",
                    "Find your domain and click Manage",
                    "Click the Advanced DNS tab",
                    "Click Add New Record",
                    `Set Type: A Record — Host: @ — Value: ${dnsInfo?.aRecord ?? "76.76.21.21"} — TTL: Automatic`,
                    "Click the green checkmark to save",
                  ].map((text, i) => <Step key={i} n={i + 1} text={text} highlight={i === 5 ? dnsInfo?.aRecord ?? "76.76.21.21" : undefined} onCopy={i === 5 ? () => copyValue(dnsInfo?.aRecord ?? "76.76.21.21") : undefined} copied={copied} />)}

                  {provider === "godaddy" && [
                    "Log in to godaddy.com",
                    "Click your name (top right) → My Products",
                    "Find your domain and click DNS",
                    "Click Add New Record",
                    `Set Type: A — Name: @ — Value: ${dnsInfo?.aRecord ?? "76.76.21.21"} — TTL: 1 Hour`,
                    "Click Save",
                  ].map((text, i) => <Step key={i} n={i + 1} text={text} highlight={i === 4 ? dnsInfo?.aRecord ?? "76.76.21.21" : undefined} onCopy={i === 4 ? () => copyValue(dnsInfo?.aRecord ?? "76.76.21.21") : undefined} copied={copied} />)}

                  {provider === "other" && [
                    "Log in to your domain provider",
                    "Find DNS Settings or Manage DNS",
                    `Add an A record — Name: @ — Value: ${dnsInfo?.aRecord ?? "76.76.21.21"} — TTL: Auto`,
                    "Save the record",
                  ].map((text, i) => <Step key={i} n={i + 1} text={text} highlight={i === 2 ? dnsInfo?.aRecord ?? "76.76.21.21" : undefined} onCopy={i === 2 ? () => copyValue(dnsInfo?.aRecord ?? "76.76.21.21") : undefined} copied={copied} />)}

                  <p className="text-xs text-white/35 pt-1">
                    Your site will be live on <strong className="text-white/60">{currentDomain}</strong> within 10–30 minutes after saving.
                  </p>
                </div>
              )}
            </div>

            {/* Back to dashboard */}
            <Link href={`/dashboard?site=${siteId}`}
              className="block w-full text-center bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] text-sm font-bold py-3 rounded-xl transition-colors">
              ✓ Done — back to dashboard
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
