import { NextRequest, NextResponse } from "next/server";

const VERCEL_IP = "76.76.21.21";
const VERCEL_CNAME = "cname.vercel-dns.com";

export async function GET(req: NextRequest) {
  const domain = req.nextUrl.searchParams.get("domain");
  if (!domain) return NextResponse.json({ error: "Missing domain" }, { status: 400 });

  const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");

  try {
    // Use Cloudflare DNS-over-HTTPS to check without network restrictions
    const isWww = clean.startsWith("www.");
    const recordType = isWww ? "CNAME" : "A";

    const dnsRes = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(clean)}&type=${recordType}`,
      { headers: { Accept: "application/dns-json" } }
    );

    if (!dnsRes.ok) {
      return NextResponse.json({ connected: false, reason: "DNS lookup failed" });
    }

    const data = await dnsRes.json() as { Answer?: { data: string }[] };
    const answers = data.Answer || [];

    if (isWww) {
      // For www — check CNAME points to Vercel
      const cnameMatch = answers.some(a => a.data.replace(/\.$/, "") === VERCEL_CNAME);
      // Also try A record as fallback (some providers flatten CNAME)
      if (!cnameMatch) {
        const aRes = await fetch(
          `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(clean)}&type=A`,
          { headers: { Accept: "application/dns-json" } }
        );
        if (aRes.ok) {
          const aData = await aRes.json() as { Answer?: { data: string }[] };
          const aAnswers = aData.Answer || [];
          const aMatch = aAnswers.some(a => a.data === VERCEL_IP);
          return NextResponse.json({ connected: aMatch, resolvedTo: aAnswers.map(a => a.data) });
        }
      }
      return NextResponse.json({ connected: cnameMatch, resolvedTo: answers.map(a => a.data) });
    } else {
      // For apex — check A record points to Vercel IP
      const aMatch = answers.some(a => a.data === VERCEL_IP);
      return NextResponse.json({ connected: aMatch, resolvedTo: answers.map(a => a.data) });
    }
  } catch (err) {
    console.error("DNS check error:", err);
    return NextResponse.json({ connected: false, reason: "DNS check failed" });
  }
}
