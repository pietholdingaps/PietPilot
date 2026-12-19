import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";

export async function GET(req: NextRequest) {
  const email = req.nextUrl.searchParams.get("email");
  if (!email) return NextResponse.json({ status: null });

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

  try {
    const customers = await stripe.customers.list({ email, limit: 1 });
    const customer = customers.data[0];
    if (!customer) return NextResponse.json({ status: null });

    const subs = await stripe.subscriptions.list({ customer: customer.id, limit: 1 });
    const sub = subs.data[0];
    if (!sub) return NextResponse.json({ status: null });

    const trialEnd = sub.trial_end ? new Date(sub.trial_end * 1000) : null;
    const isTrialing = sub.status === "trialing" && trialEnd && trialEnd > new Date();

    const planName = "PietPilot";

    // Next billing date (current_period_end exists at runtime; cast to access it)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const periodEnd = (sub as any).current_period_end as number | undefined;
    const currentPeriodEnd = periodEnd ? new Date(periodEnd * 1000).toISOString() : null;

    return NextResponse.json({
      status: sub.status,
      isTrialing,
      trialEnd: trialEnd ? trialEnd.toISOString() : null,
      cancelAtPeriodEnd: sub.cancel_at_period_end,
      planName,
      currentPeriodEnd,
    });
  } catch {
    return NextResponse.json({ status: null });
  }
}
