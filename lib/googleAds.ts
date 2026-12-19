import { OAuth2Client } from "google-auth-library";

const MCC_ID = (process.env.GOOGLE_ADS_MCC_ID || "4781206805").replace(/-/g, "");
const BASE = "https://googleads.googleapis.com/v23";

async function getAccessToken(): Promise<string> {
  const client = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );
  client.setCredentials({ refresh_token: process.env.GOOGLE_ADS_REFRESH_TOKEN });
  const { token } = await client.getAccessToken();
  if (!token) throw new Error("Could not get Google Ads access token");
  return token;
}

function headers(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN!,
    "login-customer-id": MCC_ID,
    "Content-Type": "application/json",
  };
}

// Generic mutate helper
async function mutate(customerId: string, resource: string, operations: unknown[], token: string) {
  const res = await fetch(`${BASE}/customers/${customerId}/${resource}:mutate`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ operations }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(json.error || json));
  return json;
}

// Generic search (GAQL)
async function search(customerId: string, query: string, token: string) {
  const res = await fetch(`${BASE}/customers/${customerId}/googleAds:search`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ query }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(json.error || json));
  return (json.results || []) as Record<string, unknown>[];
}

// Extract numeric ID from resource name "customers/x/campaigns/123" → "123"
function resourceId(name: string): string {
  return name.split("/").pop() || "";
}

export type CampaignInput = {
  customerId: string;
  campaignName: string;
  dailyBudgetUsd: number;
  ads: { headlines: string[]; descriptions: string[] }[];
  keywords: string[];
  negativeKeywords?: string[];
  finalUrl: string;
  focusService: string;
};

export type GoogleCampaignIds = {
  googleCampaignId: string;
  googleAdGroupId: string;
  googleBudgetId: string;
};

export async function createGoogleAdsCampaign(input: CampaignInput): Promise<GoogleCampaignIds> {
  const token = await getAccessToken();
  const cid = input.customerId.replace(/-/g, "");

  // 1. Create budget
  const budgetMicros = Math.round(input.dailyBudgetUsd * 1_000_000);
  const budgetResult = await mutate(cid, "campaignBudgets", [{
    create: {
      name: `PietPilot Budget — ${input.campaignName} — ${Date.now()}`,
      amountMicros: String(budgetMicros),
      deliveryMethod: "STANDARD",
    },
  }], token);
  const budgetResourceName = budgetResult.results[0].resourceName as string;

  // 2. Create campaign (Maximize Clicks = smart bidding, no manual bid needed)
  const campaignResult = await mutate(cid, "campaigns", [{
    create: {
      name: `${input.campaignName} — ${Date.now()}`,
      advertisingChannelType: "SEARCH",
      status: "ENABLED",
      targetSpend: {},
      campaignBudget: budgetResourceName,
      networkSettings: {
        targetGoogleSearch: true,
        targetSearchNetwork: true,
        targetContentNetwork: false,
        targetPartnerSearchNetwork: false,
      },
      containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
    },
  }], token);
  const campaignResourceName = campaignResult.results[0].resourceName as string;
  const googleCampaignId = resourceId(campaignResourceName);

  // 3. Add negative keywords at campaign level
  if (input.negativeKeywords && input.negativeKeywords.length > 0) {
    const negOps = input.negativeKeywords.map((kw) => ({
      create: {
        campaign: campaignResourceName,
        negative: true,
        keyword: { text: kw, matchType: "BROAD" },
      },
    }));
    await mutate(cid, "campaignCriteria", negOps, token).catch(() => {});
  }

  // 4. Create ad group
  const adGroupResult = await mutate(cid, "adGroups", [{
    create: {
      name: `${input.campaignName} — Ad Group`,
      campaign: campaignResourceName,
      type: "SEARCH_STANDARD",
      status: "ENABLED",
    },
  }], token);
  const adGroupResourceName = adGroupResult.results[0].resourceName as string;
  const googleAdGroupId = resourceId(adGroupResourceName);

  // 5. Add keywords
  if (input.keywords.length > 0) {
    const kwOps = input.keywords.slice(0, 20).map((kw) => ({
      create: {
        adGroup: adGroupResourceName,
        status: "ENABLED",
        keyword: { text: kw.toLowerCase(), matchType: "PHRASE" },
      },
    }));
    await mutate(cid, "adGroupCriteria", kwOps, token).catch(() => {});
  }

  // 6. Create responsive search ads (one per AI variant)
  const [trade, area] = [input.focusService, ""].map((s) =>
    s.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 15)
  );
  for (const ad of input.ads.slice(0, 3)) {
    const headlines = ad.headlines.slice(0, 3).map((text) => ({
      text: text.slice(0, 30),
    }));
    const descriptions = ad.descriptions.slice(0, 2).map((text) => ({
      text: text.slice(0, 90),
    }));
    await mutate(cid, "adGroupAds", [{
      create: {
        adGroup: adGroupResourceName,
        status: "ENABLED",
        ad: {
          responsiveSearchAd: {
            headlines,
            descriptions,
            ...(trade && { path1: trade }),
            ...(area && { path2: area }),
          },
          finalUrls: [input.finalUrl],
        },
      },
    }], token).catch(() => {});
  }

  return {
    googleCampaignId,
    googleAdGroupId,
    googleBudgetId: resourceId(budgetResourceName),
  };
}

export type CampaignStats = {
  clicks: number;
  impressions: number;
  costUsd: number;
  conversions: number;
};

export async function getCampaignStats(customerId: string, googleCampaignId: string): Promise<CampaignStats> {
  const token = await getAccessToken();
  const cid = customerId.replace(/-/g, "");
  const rows = await search(cid, `
    SELECT
      campaign.id,
      metrics.clicks,
      metrics.impressions,
      metrics.cost_micros,
      metrics.conversions
    FROM campaign
    WHERE campaign.id = ${googleCampaignId}
      AND segments.date DURING LAST_30_DAYS
  `, token);
  if (!rows.length) return { clicks: 0, impressions: 0, costUsd: 0, conversions: 0 };
  const m = rows[0].metrics as Record<string, number | undefined>;
  return {
    clicks: Number(m?.clicks || 0),
    impressions: Number(m?.impressions || 0),
    costUsd: Number(m?.costMicros || 0) / 1_000_000,
    conversions: Number(m?.conversions || 0),
  };
}

// Account health: tells the customer when their ads should be running but aren't.
// Google's API does NOT expose "paused for unpaid balance" (customer + billing still read
// ENABLED/APPROVED), so a billing problem shows up as zero impressions on a running campaign.
export type AdsHealthProblem = "account_suspended" | "paused_in_google" | "not_showing";

export async function getAdsHealth(
  customerId: string,
  runningCampaigns: { googleCampaignId: string; startedAt?: string }[]
): Promise<AdsHealthProblem | null> {
  if (!runningCampaigns.length) return null;
  const token = await getAccessToken();
  const cid = customerId.replace(/-/g, "");

  const [customer] = await search(cid, "SELECT customer.status FROM customer", token);
  const status = (customer?.customer as { status?: string } | undefined)?.status;
  if (status && status !== "ENABLED") return "account_suspended";

  const ids = runningCampaigns.map(c => c.googleCampaignId).join(",");
  const statusRows = await search(cid, `SELECT campaign.id, campaign.status FROM campaign WHERE campaign.id IN (${ids})`, token);
  const enabledInGoogle = statusRows.filter(r => (r.campaign as { status?: string }).status === "ENABLED");
  if (enabledInGoogle.length === 0) return "paused_in_google";

  // Only judge campaigns that have had time to get through Google's ad review
  const DAY = 86_400_000;
  const old = runningCampaigns.filter(c => !c.startedAt || Date.now() - new Date(c.startedAt).getTime() > 4 * DAY);
  if (!old.length) return null;

  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const from = fmt(new Date(Date.now() - 3 * DAY));
  const to = fmt(new Date(Date.now() - 1 * DAY));
  const metricRows = await search(cid, `
    SELECT campaign.id, metrics.impressions FROM campaign
    WHERE campaign.id IN (${old.map(c => c.googleCampaignId).join(",")})
      AND segments.date BETWEEN '${from}' AND '${to}'
  `, token);
  const impressions = metricRows.reduce((sum, r) => sum + Number((r.metrics as { impressions?: string })?.impressions || 0), 0);
  return impressions === 0 ? "not_showing" : null;
}

// Creates a "Contact form submission" conversion action and returns the conversion label
export async function createConversionAction(customerId: string): Promise<string | null> {
  try {
    const token = await getAccessToken();
    const cid = customerId.replace(/-/g, "");
    const result = await mutate(cid, "conversionActions", [{
      create: {
        name: `PietPilot — Contact Form — ${Date.now()}`,
        type: "WEBPAGE",
        category: "CONTACT",
        status: "ENABLED",
        viewThroughLookbackWindowDays: 1,
        clickThroughLookbackWindowDays: 30,
        valueSettings: { alwaysUseDefaultValue: true, defaultValue: 0 },
      },
    }], token);
    const resourceName = result.results?.[0]?.resourceName as string;
    if (!resourceName) return null;
    // Fetch the tag snippet to get the conversion label
    const conversionActionId = resourceId(resourceName);
    const fetchRes = await fetch(
      `${BASE}/customers/${cid}/conversionActions/${conversionActionId}?fields=tag_snippets`,
      { headers: { Authorization: `Bearer ${token}`, "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN!, "login-customer-id": MCC_ID } }
    );
    if (!fetchRes.ok) return conversionActionId; // Fall back to ID as label
    const fetchData = await fetchRes.json() as { tagSnippets?: { eventSnippet?: string }[] };
    // Extract label from event snippet: gtag_event_snippet for WEBPAGE type
    const snippet = fetchData.tagSnippets?.[0]?.eventSnippet || "";
    const labelMatch = snippet.match(/'send_to':\s*'AW-\d+\/([^']+)'/);
    return labelMatch ? labelMatch[1] : conversionActionId;
  } catch (err) {
    console.error("Could not create conversion action:", err);
    return null;
  }
}

export async function pauseResumeCampaign(customerId: string, googleCampaignId: string, pause: boolean): Promise<void> {
  const token = await getAccessToken();
  const cid = customerId.replace(/-/g, "");
  await mutate(cid, "campaigns", [{
    update: {
      resourceName: `customers/${cid}/campaigns/${googleCampaignId}`,
      status: pause ? "PAUSED" : "ENABLED",
    },
    updateMask: "status",
  }], token);
}

export async function updateCampaignBudget(customerId: string, googleBudgetId: string, dailyBudgetUsd: number): Promise<void> {
  const token = await getAccessToken();
  const cid = customerId.replace(/-/g, "");
  await mutate(cid, "campaignBudgets", [{
    update: {
      resourceName: `customers/${cid}/campaignBudgets/${googleBudgetId}`,
      amountMicros: String(Math.round(dailyBudgetUsd * 1_000_000)),
    },
    updateMask: "amount_micros",
  }], token);
}

export async function deleteCampaign(customerId: string, googleCampaignId: string): Promise<void> {
  const token = await getAccessToken();
  const cid = customerId.replace(/-/g, "");
  await mutate(cid, "campaigns", [{
    remove: `customers/${cid}/campaigns/${googleCampaignId}`,
  }], token);
}

// Get approval/review status for all ads in a customer account, keyed by googleCampaignId
export async function getAdReviewStatus(customerId: string): Promise<Record<string, "approved" | "in_review" | "disapproved">> {
  const token = await getAccessToken();
  const cid = customerId.replace(/-/g, "");
  const rows = await search(cid, `
    SELECT
      ad_group_ad.policy_summary.approval_status,
      ad_group_ad.policy_summary.review_status,
      campaign.id
    FROM ad_group_ad
    WHERE campaign.status != 'REMOVED'
      AND ad_group_ad.status != 'REMOVED'
  `, token);

  // Per campaign: if any ad is disapproved → disapproved, if any is in review → in_review, else approved
  const map: Record<string, "approved" | "in_review" | "disapproved"> = {};
  for (const row of rows) {
    const r = row as Record<string, Record<string, string>>;
    const campaignId = r.campaign?.id;
    if (!campaignId) continue;
    const policySum = (r.adGroupAd as unknown as Record<string, Record<string, string>> | undefined)?.policySummary;
    const approval = policySum?.approvalStatus;
    const review = policySum?.reviewStatus;
    const current = map[campaignId];
    let next: "approved" | "in_review" | "disapproved";
    if (approval === "DISAPPROVED") {
      next = "disapproved";
    } else if (review === "REVIEW_IN_PROGRESS" || approval === "UNKNOWN") {
      next = "in_review";
    } else {
      next = "approved";
    }
    // Worst status wins
    if (!current || next === "disapproved" || (next === "in_review" && current === "approved")) {
      map[campaignId] = next;
    }
  }
  return map;
}

// Send MCC manager link request to a customer account
export async function sendMccInvite(customerId: string): Promise<void> {
  const token = await getAccessToken();
  const cid = customerId.replace(/-/g, "");
  // customerClientLinks:mutate is called on the MCC's customer ID
  // Uses singular "operation" field (not array) per Google Ads API v23
  const url = `${BASE}/customers/${MCC_ID}/customerClientLinks:mutate`;
  console.log("sendMccInvite — MCC_ID:", MCC_ID, "cid:", cid, "url:", url);
  const res = await fetch(url, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      operation: {
        create: {
          clientCustomer: `customers/${cid}`,
        },
      },
    }),
  });
  const rawText = await res.text();
  console.log("sendMccInvite — status:", res.status, "body:", rawText.slice(0, 500));
  if (!res.ok) {
    let parsed: unknown;
    try { parsed = JSON.parse(rawText); } catch { parsed = rawText; }
    throw new Error(typeof parsed === "object" ? JSON.stringify(parsed) : String(parsed));
  }
}

// Check if developer token + credentials are configured
export function googleAdsConfigured(): boolean {
  return !!(
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN &&
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_ADS_REFRESH_TOKEN
  );
}
