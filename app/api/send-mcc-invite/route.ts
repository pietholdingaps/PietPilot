import { NextRequest, NextResponse } from "next/server";
import { sendMccInvite } from "@/lib/googleAds";
import { requireUser } from "@/lib/siteAuth";

export async function POST(req: NextRequest) {
  try {
    const { customerId } = await req.json();
    if (!customerId) return NextResponse.json({ error: "Missing customerId" }, { status: 400 });
    const auth = await requireUser();
    if (!auth.ok) return auth.response;
    await sendMccInvite(customerId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("MCC invite error:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
