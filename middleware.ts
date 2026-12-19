import { NextResponse, type NextRequest } from "next/server";

const PIETPILOT_HOSTS = ["pietpilot.com", "www.pietpilot.com", "localhost"];

export async function middleware(request: NextRequest) {
  const host = request.headers.get("host") || "";
  const hostname = host.split(":")[0];

  // Skip PietPilot's own domains, localhost, and Vercel preview URLs
  if (
    PIETPILOT_HOSTS.some((h) => hostname === h) ||
    hostname.endsWith(".vercel.app")
  ) {
    return NextResponse.next();
  }

  // Custom domain — look up which site owns it
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/onboarding_submissions?custom_domain=eq.${hostname}&select=id&limit=1`,
      {
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}`,
        },
      }
    );
    const data = await res.json();

    if (Array.isArray(data) && data[0]?.id) {
      const siteId = data[0].id;
      const rewriteUrl = request.nextUrl.clone();

      // Strip /site/[siteId] prefix if already in the path
      // (prevents double-rewrite when links still include the uuid prefix)
      let path = request.nextUrl.pathname;
      const sitePrefix = `/site/${siteId}`;
      if (path.startsWith(sitePrefix)) {
        path = path.slice(sitePrefix.length) || "/";
      }

      rewriteUrl.pathname = `/site/${siteId}${path === "/" ? "" : path}`;
      const reqHeaders = new Headers(request.headers);
      reqHeaders.set("x-custom-domain", "1");
      return NextResponse.rewrite(rewriteUrl, { request: { headers: reqHeaders } });
    }
  } catch (e) {
    console.error("Domain middleware error:", e);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/).*)"],
};
