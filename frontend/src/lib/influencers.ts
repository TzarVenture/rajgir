import type { ApiInfluencerProfileInput, ApiInfluencerStatus, ApiReferralAccess, ApiSocialAccount, ApiSocialAccountInput, ApiSocialPlatform } from "@/lib/api";

/** Influencer rules shared by the application form, the influencer's dashboard and the admin console. */

export const SOCIAL_PLATFORMS: { value: ApiSocialPlatform; label: string; placeholder: string }[] = [
  { value: "INSTAGRAM", label: "Instagram", placeholder: "instagram.com/yourname or @yourname" },
  { value: "YOUTUBE", label: "YouTube", placeholder: "youtube.com/@yourchannel or @yourchannel" },
  { value: "FACEBOOK", label: "Facebook", placeholder: "facebook.com/yourpage" },
  { value: "X", label: "X (Twitter)", placeholder: "x.com/yourname or @yourname" },
  { value: "STRAVA", label: "Strava", placeholder: "strava.com/athletes/12345" },
  { value: "WEBSITE", label: "Website or blog", placeholder: "https://yourblog.com" },
];

export const MAX_SOCIAL_ACCOUNTS = 10;

export const platformLabel = (platform: string): string => SOCIAL_PLATFORMS.find((p) => p.value === platform)?.label ?? platform;
export const platformPlaceholder = (platform: ApiSocialPlatform): string => SOCIAL_PLATFORMS.find((p) => p.value === platform)?.placeholder ?? "";
/** YouTube has subscribers, a website has visitors, everything else has followers. */
export const audienceWord = (platform: string): string => (platform === "YOUTUBE" ? "subscribers" : platform === "WEBSITE" ? "monthly visitors" : "followers");

export const STATUS_LABELS: Record<ApiInfluencerStatus, string> = {
  pending: "Under review",
  approved: "Approved",
  rejected: "Not approved",
  suspended: "Suspended",
  removed: "Removed",
};

export const ACCESS_LABELS: Record<ApiReferralAccess, string> = {
  none: "Not requested",
  requested: "Requested",
  enabled: "On",
  disabled: "Off",
};

/** Pages a referral link may open (the API accepts only these). */
export const REFERRAL_DESTINATIONS = [
  { value: "/", label: "Home page" },
  { value: "/register/runner", label: "Runner registration" },
  { value: "/tourism", label: "Travel and stay" },
];
export const destinationLabel = (value: string): string => REFERRAL_DESTINATIONS.find((d) => d.value === value)?.label ?? value;

export const formatCount = (n: number | null | undefined): string => (n == null ? "Not given" : n.toLocaleString("en-IN"));

/** "45,000" -> 45000, "" -> null (not given), anything else -> undefined (not a whole number). */
export function parseCount(text: string): number | null | undefined {
  const digits = text.replace(/[,\s]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return /^\d+$/.test(digits) && n <= 2_000_000_000 ? n : undefined;
}

export const mainAccount = <T extends { isPrimary: boolean }>(accounts: T[]): T | undefined => accounts.find((a) => a.isPrimary) ?? accounts[0];

/** "Instagram, 45,000 followers" */
export function accountSummary(account: Pick<ApiSocialAccount, "platform" | "followers"> | undefined): string {
  if (!account) return "No social account";
  return account.followers == null ? platformLabel(account.platform) : `${platformLabel(account.platform)}, ${formatCount(account.followers)} ${audienceWord(account.platform)}`;
}

/** What is typed in the social account form. */
export interface SocialDraft {
  platform: ApiSocialPlatform;
  profile: string;
  followers: string;
  avgReach: string;
}

export const emptySocial = (platform: ApiSocialPlatform = "INSTAGRAM"): SocialDraft => ({ platform, profile: "", followers: "", avgReach: "" });

export const socialDraft = (a: ApiSocialAccount): SocialDraft => ({
  platform: a.platform,
  profile: a.url,
  followers: a.followers == null ? "" : String(a.followers),
  avgReach: a.avgReach == null ? "" : String(a.avgReach),
});

/** Checks one typed account. The API checks the link itself; this catches the simple mistakes before sending. */
export function socialInput(
  draft: SocialDraft,
  options: { youtubeAuto?: boolean; staff?: boolean } = {},
): { ok: true; value: ApiSocialAccountInput } | { ok: false; error: string } {
  const name = platformLabel(draft.platform);
  if (!draft.profile.trim()) return { ok: false, error: `Enter the link or username of your ${name} account.` };
  const followers = parseCount(draft.followers);
  if (followers === undefined) return { ok: false, error: `${name}: enter ${audienceWord(draft.platform)} as a whole number, for example 45000.` };
  const avgReach = parseCount(draft.avgReach);
  if (avgReach === undefined) return { ok: false, error: `${name}: enter average reach as a whole number, for example 12000.` };
  if (followers === null && !followersOptional(draft.platform, options)) return { ok: false, error: `Enter the number of ${audienceWord(draft.platform)} for ${name}.` };
  return { ok: true, value: { platform: draft.platform, profile: draft.profile.trim(), followers, avgReach } };
}

export const followersOptional = (platform: ApiSocialPlatform, { youtubeAuto = false, staff = false }: { youtubeAuto?: boolean; staff?: boolean }): boolean =>
  staff || platform === "WEBSITE" || (platform === "YOUTUBE" && youtubeAuto);

export const EMPTY_PROFILE: ApiInfluencerProfileInput = { stageName: "", city: "", country: "India", bio: "", languages: "", targetNiche: "", collaborationDeliverables: "" };

export function profileInput(p: { [K in keyof ApiInfluencerProfileInput]: string | null }): ApiInfluencerProfileInput {
  return {
    stageName: p.stageName ?? "",
    city: p.city ?? "",
    country: p.country ?? "",
    bio: p.bio ?? "",
    languages: p.languages ?? "",
    targetNiche: p.targetNiche ?? "",
    collaborationDeliverables: p.collaborationDeliverables ?? "",
  };
}
