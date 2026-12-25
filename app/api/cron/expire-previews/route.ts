import { NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Runs daily (vercel.json). Safe to call by anyone: it only removes previews that already expired.
export async function GET() {
  const { error, count } = await createSupabaseAdmin()
    .from("previews")
    .delete({ count: "exact" })
    .lt("expires_at", new Date().toISOString());
  if (error) {
    console.error("expire-previews error:", error.message);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
  return NextResponse.json({ deleted: count });
}
