"use client";

import { useState } from "react";

type Row = {
  token: string; view_count: number; claimed_at: string | null; expires_at: string;
  prospects: { business_name: string; trade: string; area: string; status: string };
};

const FIELDS = [
  ["businessName", "Business name"],
  ["trade", "Trade (e.g. Roofing)"],
  ["area", "Area (e.g. Austin, TX)"],
  ["phone", "Phone"],
  ["services", "Services, separated by commas (optional for roofing, plumbing, HVAC, electrical)"],
] as const;

export default function AdminPreviewsPage() {
  const [password, setPassword] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [form, setForm] = useState<Record<string, string>>({ template: "classic" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");

  async function load() {
    setError("");
    const res = await fetch("/api/admin/previews", { headers: { "x-admin-key": password } });
    if (!res.ok) { setError(res.status === 401 ? "Wrong password." : "Could not load previews."); return; }
    setRows((await res.json()).previews);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setCreated("");
    try {
      const res = await fetch("/api/admin/previews", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-key": password },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error || "Could not build the preview."); return; }
      setCreated(`${window.location.origin}/preview/${json.token}`);
      setForm({ template: form.template });
      await load();
    } catch {
      setError("Could not build the preview. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const input = "w-full bg-white/[0.05] border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder-white/40 outline-none focus:border-[#f59e0b]/50";
  const button = "bg-[#f59e0b] hover:bg-[#fbbf24] disabled:opacity-40 text-[#0b1220] font-bold text-sm px-6 py-3 rounded-xl";

  return (
    <div className="min-h-screen bg-[#0b1220] text-[#eef1f6] px-6 py-12">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-extrabold mb-8">Website previews</h1>
        {!rows ? (
          <form onSubmit={(e) => { e.preventDefault(); load(); }} className="max-w-xs space-y-4">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Admin password" className={input} />
            <button className={button} disabled={!password}>Enter</button>
          </form>
        ) : (
          <>
            <form onSubmit={create} className="space-y-3 mb-10">
              {FIELDS.map(([key, label]) => (
                <input key={key} value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} placeholder={label} aria-label={label} className={input} />
              ))}
              <select value={form.template} onChange={(e) => setForm({ ...form, template: e.target.value })} aria-label="Design" className={`${input} [&>option]:text-black`}>
                <option value="classic">Classic</option>
                <option value="bold">Bold</option>
                <option value="warm">Warm</option>
              </select>
              <button className={button} disabled={busy}>{busy ? "Building…" : "Build preview"}</button>
            </form>
            {created && <p className="mb-8 text-sm">Ready: <a href={created} target="_blank" className="text-[#f59e0b] underline break-all">{created}</a></p>}
            <div className="space-y-2">
              {rows.map((r) => (
                <a key={r.token} href={`/preview/${r.token}`} target="_blank" className="flex justify-between gap-4 rounded-xl border border-white/10 px-4 py-3 text-sm hover:bg-white/[0.04]">
                  <span><strong>{r.prospects.business_name}</strong> <span className="text-white/60">{r.prospects.trade}, {r.prospects.area}</span></span>
                  <span className="text-white/60 whitespace-nowrap">{r.claimed_at ? "Claimed" : `${r.view_count} views`} · expires {new Date(r.expires_at).toLocaleDateString()}</span>
                </a>
              ))}
              {rows.length === 0 && <p className="text-white/60 text-sm">No previews yet.</p>}
            </div>
          </>
        )}
        {error && <p className="text-red-300 text-sm mt-4">{error}</p>}
      </div>
    </div>
  );
}
