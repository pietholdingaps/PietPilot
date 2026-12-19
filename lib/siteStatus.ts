// A customer's website goes offline when their PietPilot subscription has ended.
// "past_due" stays online so a failed card gets a grace period while Stripe retries.
const OFFLINE_STATUSES = ["canceled", "unpaid", "incomplete_expired"];

export function isSiteOffline(submission: { stripe_subscription_status?: string | null }): boolean {
  const status = submission.stripe_subscription_status;
  return !!status && OFFLINE_STATUSES.includes(status);
}
