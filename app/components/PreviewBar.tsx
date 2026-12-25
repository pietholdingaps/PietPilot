"use client";

import { useEffect, useState } from "react";

export default function PreviewBar({ token, businessName, expiresAt }: { token: string; businessName: string; expiresAt: string }) {
  const [state, setState] = useState<"idle" | "confirm" | "removing" | "removed" | "error">("idle");

  useEffect(() => {
    const key = `pp_viewed_${token}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch { /* count it anyway */ }
    fetch(`/api/preview/${token}`, { method: "POST" }).catch(() => {});
  }, [token]);

  async function remove() {
    setState("removing");
    const res = await fetch(`/api/preview/${token}`, { method: "DELETE" }).catch(() => null);
    setState(res?.ok ? "removed" : "error");
  }

  if (state === "removed") {
    return (
      <div className="fixed inset-0 z-50 bg-[#0b1220] text-[#eef1f6] flex flex-col items-center justify-center text-center px-6">
        <p className="text-2xl font-bold mb-2">This draft has been deleted.</p>
        <p className="text-white/60 text-sm">We won&apos;t contact you again.</p>
      </div>
    );
  }

  const date = new Date(expiresAt).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  const asking = state === "confirm" || state === "removing";

  return (
    <>
      <div className="h-40 sm:h-24" style={{ background: "#0b1220" }} />
      <div className="fixed bottom-0 inset-x-0 z-50 bg-[#0b1220] text-[#eef1f6] border-t border-white/10 px-5 py-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
          <p className="text-sm text-white/70 flex-1">
            <strong className="text-white">Private draft made by PietPilot for {businessName}.</strong>{" "}
            Not published, and deleted on {date}. The text and photos are suggestions you can change.
          </p>
          <div className="flex items-center gap-4 text-sm">
            {asking ? (
              <>
                <button onClick={remove} disabled={state === "removing"} className="font-bold text-red-300 hover:text-red-200">
                  {state === "removing" ? "Deleting…" : "Yes, delete it"}
                </button>
                <button onClick={() => setState("idle")} className="text-white/70 hover:text-white">Keep it</button>
              </>
            ) : (
              <button onClick={() => setState("confirm")} className="text-white/70 hover:text-white underline underline-offset-4">
                {state === "error" ? "Couldn't delete, try again" : "Delete this page"}
              </button>
            )}
            <a href={`/onboarding?claim=${token}`} className="bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0b1220] font-bold px-6 py-3 rounded-xl transition-colors whitespace-nowrap">
              Make it mine →
            </a>
          </div>
        </div>
      </div>
    </>
  );
}
