import { NextRequest, NextResponse } from "next/server";
import { OAuth2Client } from "google-auth-library";
import { requireSiteOwner } from "@/lib/siteAuth";

export async function GET(req: NextRequest) {
  const siteId = req.nextUrl.searchParams.get("site");
  const mode = req.nextUrl.searchParams.get("mode") || "admin"; // "admin" | "customer"

  // A customer may only connect Google Ads to their own site
  if (mode === "customer") {
    const owner = await requireSiteOwner(siteId);
    if (!owner.ok) return owner.response;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID || "648637108045-c99q4hrncr3qan594h00hndh9pl3365c.apps.googleusercontent.com";
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || "https://pietpilot.com"}/api/auth/google-ads/callback`;

  const client = new OAuth2Client(
    clientId,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );

  // Encode mode + siteId in state so callback knows what to do
  const state = siteId ? `customer:${siteId}` : "admin";

  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/adwords"],
    state: mode === "customer" && siteId ? state : "admin",
  });

  return NextResponse.redirect(url);
}
