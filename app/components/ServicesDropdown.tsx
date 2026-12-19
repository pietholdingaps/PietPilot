"use client";

import { useEffect, useRef, useState } from "react";

type ServiceDetail = { title: string; slug: string };

function toTitleCase(str: string) {
  return str.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

export default function ServicesDropdown({
  services,
  basePath,
  color,
  muted,
  bg,
  border,
}: {
  services: ServiceDetail[];
  basePath: string;
  color: string;
  muted: string;
  bg: string;
  border: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="cursor-pointer hover:opacity-70 transition-opacity flex items-center gap-1.5 select-none text-sm font-medium"
        style={{ color: muted, background: "none", border: "none", padding: 0 }}
      >
        We offer <span className="text-[10px] mt-0.5">▾</span>
      </button>
      {open && (
        <div
          className="absolute left-1/2 -translate-x-1/2 top-full mt-3 w-72 rounded-xl overflow-hidden shadow-2xl z-40"
          style={{ background: bg, border: `1px solid ${border}` }}
        >
          {services.map((s, i) => (
            <a
              key={i}
              href={`${basePath}/services/${s.slug}`}
              className="block px-5 py-3 text-sm font-semibold hover:opacity-70 transition-opacity border-b last:border-b-0"
              style={{ color, borderColor: `${color}0d` }}
              onClick={() => setOpen(false)}
            >
              {toTitleCase(s.title)}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
