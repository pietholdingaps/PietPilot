"use client";

import { useState } from "react";
import Link from "next/link";

type Props = {
  site: {
    id: string;
    custom_domain?: string | null;
    generated_ads?: object | null;
    custom_images?: Record<string, string> | null;
    setup_completed?: Record<string, boolean> | null;
    google_ads_connected?: boolean | null;
    google_ads_customer_id?: string | null;
  };
};

export default function SetupChecklist({ site }: Props) {
  const hasCustomServicePhoto = !!(
    site.custom_images && Object.keys(site.custom_images).some((k) => k.startsWith("service_"))
  );

  const [overrides, setOverrides] = useState<Record<string, boolean>>(
    site.setup_completed || {}
  );
  const [toggling, setToggling] = useState<string | null>(null);

  const steps = [
    {
      id: "photos",
      label: "Update service photos with your real work",
      hardDone: hasCustomServicePhoto,
      href: `/dashboard/setup/photos?site=${site.id}`,
      external: false,
    },
    {
      id: "googlemaps",
      label: "Set up Google Maps to get found locally",
      hardDone: false,
      href: "https://business.google.com/create",
      external: true,
    },
    {
      id: "domain",
      label: "Connect your own domain",
      hardDone: !!(site.custom_domain),
      href: `/dashboard/domain?site=${site.id}`,
      external: false,
    },
    {
      id: "ads",
      label: "Start Google Ads",
      hardDone: !!(site.google_ads_connected || site.google_ads_customer_id),
      href: `/ads?site=${site.id}`,
      external: false,
    },
  ];

  const isDone = (step: typeof steps[0]) => step.hardDone || !!(overrides[step.id]);

  async function toggle(stepId: string, currentlyDone: boolean) {
    if (toggling) return;
    setToggling(stepId);
    const newVal = !currentlyDone;
    const newOverrides = { ...overrides, [stepId]: newVal };
    setOverrides(newOverrides);
    try {
      await fetch("/api/dashboard/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site.id, setup_completed: newOverrides }),
      });
    } catch {
      setOverrides(overrides);
    } finally {
      setToggling(null);
    }
  }

  const doneCount = steps.filter((s) => isDone(s)).length;
  if (doneCount === steps.length) return null;

  const pct = Math.round((doneCount / steps.length) * 100);

  return (
    <div className="mb-8 rounded-2xl overflow-hidden">
      {/* Top bar */}
      <div className="bg-[#f59e0b] px-5 py-3 flex items-center justify-between">
        <p className="text-[#0b1220] text-sm font-extrabold tracking-tight">
          Get the most out of PietPilot
        </p>
        <div className="flex items-center gap-2">
          <div className="w-20 h-1.5 bg-[#0b1220]/20 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0b1220] rounded-full transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="text-[#0b1220]/60 text-xs font-bold tabular-nums">{doneCount}/{steps.length}</span>
        </div>
      </div>

      {/* Steps */}
      <div className="bg-[#0f1a2e] border border-t-0 border-white/[0.06] rounded-b-2xl divide-y divide-white/[0.04]">
        {steps.map((step) => {
          const done = isDone(step);
          const isToggling = toggling === step.id;

          return (
            <div key={step.id} className="flex items-center gap-3 px-5 py-3.5">
              {/* Status dot */}
              <span className={`w-2 h-2 rounded-full flex-none transition-all ${done ? "bg-emerald-500" : "bg-white/20"}`} />

              {/* Label */}
              <span className={`text-sm flex-1 ${done ? "text-white/35 line-through" : "text-white/75"}`}>
                {step.external ? (
                  <a href={step.href} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                    {step.label}
                  </a>
                ) : (
                  <Link href={step.href} className="hover:text-white transition-colors">
                    {step.label}
                  </Link>
                )}
              </span>

              {/* Done toggle button */}
              <button
                type="button"
                onClick={() => toggle(step.id, done)}
                disabled={isToggling}
                className={`flex-none flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg transition-all ${
                  done
                    ? "bg-emerald-500/15 text-emerald-400 hover:bg-red-500/10 hover:text-red-400 border border-emerald-500/20 hover:border-red-500/20"
                    : "bg-white/[0.05] text-white/40 hover:bg-[#f59e0b]/15 hover:text-[#f59e0b] border border-white/[0.07] hover:border-[#f59e0b]/30"
                } ${isToggling ? "opacity-50" : ""}`}
              >
                {done ? (
                  <><span>✓</span><span>Done</span></>
                ) : (
                  <><span>○</span><span>Mark done</span></>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
