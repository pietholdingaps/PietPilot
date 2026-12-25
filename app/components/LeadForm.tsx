"use client";

import { useState } from "react";

export default function LeadForm({
  siteId,
  accent,
  accentText,
  textColor,
  mutedColor,
  cardBg,
  borderColor,
  googleAdsCustomerId,
  googleAdsConversionLabel,
  isPreview,
}: {
  siteId: string;
  accent: string;
  accentText: string;
  textColor: string;
  mutedColor: string;
  cardBg: string;
  borderColor: string;
  googleAdsCustomerId?: string;
  googleAdsConversionLabel?: string;
  isPreview?: boolean;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [honeypot, setHoneypot] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name || !email || !message) return;
    // Honeypot: if filled, silently discard (bot detected)
    if (isPreview) { setStatus("sent"); return; }
    if (honeypot) { setStatus("sent"); return; }
    setStatus("sending");
    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId, name, email, phone, message }),
      });
      if (!res.ok) throw new Error();
      setStatus("sent");
      setName(""); setEmail(""); setPhone(""); setMessage("");
      // Fire Google Ads conversion event if tracking is configured
      if (googleAdsCustomerId && googleAdsConversionLabel && typeof window !== "undefined") {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).gtag?.("event", "conversion", {
            send_to: `AW-${googleAdsCustomerId.replace(/-/g, "")}/${googleAdsConversionLabel}`,
          });
        } catch { /* ignore */ }
      }
    } catch {
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div
        className="rounded-2xl p-8 text-center"
        style={{ background: cardBg, border: `1px solid ${borderColor}` }}
      >
        <p className="font-bold text-lg mb-1">{isPreview ? "This is only a draft, so nothing was sent." : "Thanks — message sent! ✓"}</p>
        <p className="text-sm" style={{ color: mutedColor }}>{isPreview ? "On your live website, this message would go straight to you." : "Check your inbox — we've sent you a confirmation. We'll be in touch soon."}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl p-6 sm:p-8 space-y-4"
      style={{ background: cardBg, border: `1px solid ${borderColor}` }}
    >
      <div className="grid sm:grid-cols-2 gap-4">
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          className="w-full rounded-xl px-4 py-3 text-sm outline-none transition-colors"
          style={{ background: "transparent", border: `1px solid ${borderColor}`, color: textColor }}
        />
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email"
          className="w-full rounded-xl px-4 py-3 text-sm outline-none transition-colors"
          style={{ background: "transparent", border: `1px solid ${borderColor}`, color: textColor }}
        />
      </div>
      <input
        type="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="Phone number (optional)"
        className="w-full rounded-xl px-4 py-3 text-sm outline-none transition-colors"
        style={{ background: "transparent", border: `1px solid ${borderColor}`, color: textColor }}
      />
      {/* Honeypot field — hidden from humans, bots fill it */}
      <input
        type="text"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        style={{ display: "none" }}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />
      <textarea
        required
        rows={4}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="What can we help you with?"
        className="w-full rounded-xl px-4 py-3 text-sm outline-none resize-none transition-colors"
        style={{ background: "transparent", border: `1px solid ${borderColor}`, color: textColor }}
      />
      <button
        type="submit"
        disabled={status === "sending"}
        style={{ background: accent, color: accentText }}
        className="w-full inline-flex items-center justify-center gap-2 font-bold text-base px-8 py-3.5 rounded-xl shadow-sm hover:opacity-90 disabled:opacity-60 transition-opacity"
      >
        {status === "sending" ? "Sending..." : "Send message"}
      </button>
      {status === "error" && (
        <p className="text-sm text-center" style={{ color: "#ef4444" }}>
          Something went wrong — please try calling or emailing us directly.
        </p>
      )}
    </form>
  );
}
