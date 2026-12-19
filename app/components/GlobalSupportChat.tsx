"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import SupportChat from "./SupportChat";

const APP_ROUTES = ["/dashboard", "/ads", "/leads", "/profile"];

function GlobalSupportChatInner() {
  const pathname = usePathname();
  const [siteId, setSiteId] = useState<string | null>(null);

  const isAppPage = APP_ROUTES.some((r) => pathname.startsWith(r));

  useEffect(() => {
    if (!isAppPage) return;
    // Read from URL directly (most reliable)
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("site");
    const fromStorage = localStorage.getItem("pietpilot_site_id");
    setSiteId(fromUrl || fromStorage);
  }, [pathname, isAppPage]);

  if (!isAppPage || !siteId) return null;
  return <SupportChat siteId={siteId} />;
}

export default function GlobalSupportChat() {
  return (
    <Suspense fallback={null}>
      <GlobalSupportChatInner />
    </Suspense>
  );
}
