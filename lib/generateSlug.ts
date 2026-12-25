// Addresses used by PietPilot's own pages. A customer site can never have one of these.
export const RESERVED_SLUGS = [
  "api", "dashboard", "onboarding", "site", "leads", "ads", "profile", "login", "contact", "sitemap", "robots",
  "preview", "admin", "privacy", "terms", "reset-password", "update-password",
];

export function generateSlug(businessName: string): string {
  return businessName
    .toLowerCase()
    .replace(/[''`]/g, "")           // remove apostrophes
    .replace(/[^a-z0-9]+/g, "-")    // non-alphanumeric → dash
    .replace(/^-+|-+$/g, "")        // trim leading/trailing dashes
    .slice(0, 60);
}
