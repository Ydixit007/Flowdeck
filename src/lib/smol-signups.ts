// Signups by source (SMOL-464). Pure, so it is testable; the backend saves `signupSource` when a store is created.

/** Mirrors SIGNUP_CHANNELS in smolBusiness-backend src/services/analytics/signupSource.ts; update both together. */
const SIGNUP_CHANNEL_LABELS: Record<string, string> = {
  instagram: "Instagram",
  search: "Search",
  ai_assistant: "AI assistant",
  social: "Other social",
  campaign: "Campaign link",
  referral: "Other website",
  blog: "Blog",
  landing_page: "Landing page",
  direct: "Direct / unknown",
};

export interface SignupRow {
  signupSource?: { channel?: string; landingPage?: string; utmCampaign?: string };
  paid: boolean;
}

const NOT_TRACKED = "Not tracked";
const GROUPS = {
  channel: (s) => SIGNUP_CHANNEL_LABELS[s.channel ?? ""] ?? s.channel ?? SIGNUP_CHANNEL_LABELS.direct!,
  page: (s) => s.landingPage ?? "Unknown",
  campaign: (s) => s.utmCampaign ?? "No campaign",
} satisfies Record<string, (source: NonNullable<SignupRow["signupSource"]>) => string>;
export type SignupGroup = keyof typeof GROUPS;

/** Signups and how many of them ever paid, most signups first; stores from before tracking stay their own row. */
export function groupSignups(rows: SignupRow[], group: SignupGroup) {
  const out = new Map<string, { label: string; signups: number; paid: number }>();
  for (const row of rows) {
    const label = row.signupSource ? GROUPS[group](row.signupSource) : NOT_TRACKED;
    const entry = out.get(label) ?? { label, signups: 0, paid: 0 };
    entry.signups += 1;
    if (row.paid) entry.paid += 1;
    out.set(label, entry);
  }
  return [...out.values()].sort((a, b) => b.signups - a.signups || b.paid - a.paid || a.label.localeCompare(b.label));
}
