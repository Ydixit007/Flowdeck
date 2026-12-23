// Shared (client + server) description of the SmolBusiness collections the admin dashboard exposes.

export type SmolKind = "text" | "money" | "number" | "date" | "bool" | "badge" | "store" | "long" | "resolved" | "email" | "phone" | "domain" | "held" | "copy";

export interface SmolColumn {
  key: string;
  label: string;
  kind?: SmolKind;
}

export interface SmolCollection {
  label: string;
  group: "Sellers" | "Commerce" | "Billing" | "Platform";
  /** Fields matched by the search box (case-insensitive substring). */
  search: string[];
  /** Fields offered as dropdown filters; options come from distinct values. */
  filters: { key: string; label: string }[];
  columns: SmolColumn[];
  defaultSort: string;
  /** Has a storeId, so it can be filtered by seller. */
  storeScoped?: boolean;
}

export const SMOL_COLLECTIONS = {
  stores: {
    label: "Sellers",
    group: "Sellers",
    search: ["storeName", "domain", "email", "phone", "instagram", "orderPrefix", "paymentConfig.upi.vpa"],
    filters: [
      { key: "status", label: "Status" },
      { key: "theme", label: "Theme" },
      { key: "credits.plan", label: "Plan" },
      { key: "paymentConfig.method", label: "Payment" },
      // Virtual: matched through sellernotes (SMOL-417), not a store field.
      { key: "tags", label: "Tag" },
    ],
    columns: [
      { key: "storeName", label: "Store" },
      { key: "domain", label: "Domain", kind: "domain" },
      { key: "email", label: "Email", kind: "email" },
      { key: "phone", label: "Phone", kind: "phone" },
      { key: "instagram", label: "Instagram" },
      { key: "paymentConfig.upi.vpa", label: "UPI ID", kind: "copy" },
      { key: "credits.balance", label: "Credits", kind: "number" },
      { key: "credits.plan", label: "Plan", kind: "badge" },
      { key: "theme", label: "Theme", kind: "badge" },
      { key: "status", label: "Status", kind: "badge" },
      { key: "ordersHeld", label: "Flagged", kind: "held" },
      { key: "createdAt", label: "Joined", kind: "date" },
      { key: "lastLoginAt", label: "Last opened", kind: "date" },
    ],
    defaultSort: "createdAt",
  },
  orders: {
    label: "Orders",
    group: "Commerce",
    search: [
      "orderNumber",
      "customerInfo.firstName",
      "customerInfo.lastName",
      "customerInfo.email",
      "customerInfo.phone",
      "shippingAddress.city",
    ],
    filters: [
      { key: "status", label: "Status" },
      { key: "paymentStatus", label: "Payment" },
      { key: "paymentInfo.method", label: "Method" },
      { key: "paymentProof.reviewStatus", label: "Payment proof" },
    ],
    columns: [
      { key: "orderNumber", label: "Order" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "customerInfo.firstName", label: "First name" },
      { key: "customerInfo.lastName", label: "Last name" },
      { key: "customerInfo.phone", label: "Phone", kind: "phone" },
      { key: "shippingAddress.city", label: "City" },
      { key: "totalAmount", label: "Total", kind: "money" },
      { key: "paymentInfo.method", label: "Method", kind: "badge" },
      { key: "paymentStatus", label: "Payment", kind: "badge" },
      { key: "paymentProof.reviewStatus", label: "Payment proof", kind: "badge" },
      { key: "status", label: "Status", kind: "badge" },
      { key: "createdAt", label: "Placed", kind: "date" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  customers: {
    label: "Customers",
    group: "Commerce",
    search: ["firstName", "lastName", "email", "phone"],
    filters: [],
    columns: [
      { key: "firstName", label: "First name" },
      { key: "lastName", label: "Last name" },
      { key: "email", label: "Email", kind: "email" },
      { key: "phone", label: "Phone", kind: "phone" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "totalOrders", label: "Orders", kind: "number" },
      { key: "totalSpent", label: "Spent", kind: "money" },
      { key: "lastOrderAt", label: "Last order", kind: "date" },
      { key: "createdAt", label: "Created", kind: "date" },
    ],
    defaultSort: "lastOrderAt",
    storeScoped: true,
  },
  products: {
    label: "Products",
    group: "Commerce",
    search: ["name", "slug", "category", "description"],
    filters: [
      { key: "category", label: "Category" },
      { key: "published", label: "Published" },
      { key: "isFeatured", label: "Featured" },
    ],
    columns: [
      { key: "name", label: "Product" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "category", label: "Category", kind: "badge" },
      { key: "price", label: "Price", kind: "money" },
      { key: "mrp", label: "MRP", kind: "money" },
      { key: "stock", label: "Stock", kind: "number" },
      { key: "purchaseCount", label: "Sold", kind: "number" },
      { key: "published", label: "Published", kind: "bool" },
      { key: "createdAt", label: "Created", kind: "date" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  reviews: {
    label: "Reviews",
    group: "Commerce",
    search: ["customerName", "customerPhone", "comment"],
    filters: [
      { key: "status", label: "Status" },
      { key: "rating", label: "Rating" },
    ],
    columns: [
      { key: "customerName", label: "Customer" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "rating", label: "Rating", kind: "number" },
      { key: "comment", label: "Comment", kind: "long" },
      { key: "status", label: "Status", kind: "badge" },
      { key: "createdAt", label: "Posted", kind: "date" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  coupons: {
    label: "Coupons",
    group: "Commerce",
    search: ["code", "description"],
    filters: [
      { key: "active", label: "Active" },
      { key: "discountType", label: "Type" },
      { key: "newCustomerOnly", label: "New customers" },
    ],
    columns: [
      { key: "code", label: "Code" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "discountType", label: "Type", kind: "badge" },
      { key: "discountValue", label: "Value", kind: "number" },
      { key: "maxDiscount", label: "Max off", kind: "money" },
      { key: "redemptionCount", label: "Used", kind: "number" },
      { key: "active", label: "Active", kind: "bool" },
      { key: "expiresAt", label: "Expires", kind: "date" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  credittransactions: {
    label: "Credit ledger",
    group: "Billing",
    search: ["reason", "metadata.orderNumber", "metadata.action"],
    filters: [
      { key: "type", label: "Type" },
      { key: "metadata.action", label: "Action" },
    ],
    columns: [
      { key: "createdAt", label: "When", kind: "date" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "type", label: "Type", kind: "badge" },
      { key: "amount", label: "Amount", kind: "number" },
      { key: "balanceAfter", label: "Balance after", kind: "number" },
      { key: "reason", label: "Reason" },
      { key: "metadata.action", label: "Action", kind: "badge" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  billingorders: {
    label: "Billing orders",
    group: "Billing",
    search: ["gatewayOrderId", "packKey"],
    filters: [
      { key: "status", label: "Status" },
      { key: "kind", label: "Kind" },
      { key: "packKey", label: "Pack" },
    ],
    columns: [
      { key: "createdAt", label: "When", kind: "date" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "kind", label: "Kind", kind: "badge" },
      { key: "packKey", label: "Pack", kind: "badge" },
      { key: "amount", label: "Amount", kind: "money" },
      { key: "creditsToGrant", label: "Credits", kind: "number" },
      { key: "gatewayOrderId", label: "Gateway ID" },
      { key: "status", label: "Status", kind: "badge" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  emailbudgets: {
    label: "Email budget",
    group: "Billing",
    search: ["day"],
    filters: [],
    columns: [
      { key: "day", label: "Day" },
      { key: "sent", label: "Sent", kind: "number" },
      { key: "createdAt", label: "Created", kind: "date" },
    ],
    defaultSort: "day",
  },
  storelayoutrevisions: {
    label: "Layout revisions",
    group: "Sellers",
    search: ["layout.theme"],
    filters: [{ key: "layout.theme", label: "Theme" }],
    columns: [
      { key: "createdAt", label: "Saved", kind: "date" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "layout.theme", label: "Theme", kind: "badge" },
      { key: "layout.version", label: "Version", kind: "number" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  announcements: {
    label: "Announcements",
    group: "Platform",
    search: ["title", "content", "key"],
    filters: [
      { key: "type", label: "Type" },
      { key: "published", label: "Published" },
    ],
    columns: [
      { key: "title", label: "Title" },
      { key: "type", label: "Type", kind: "badge" },
      { key: "content", label: "Content", kind: "long" },
      { key: "published", label: "Published", kind: "bool" },
      { key: "releasedAt", label: "Released", kind: "date" },
    ],
    defaultSort: "releasedAt",
  },
  themes: {
    label: "Themes",
    group: "Platform",
    search: ["themeName", "label", "description"],
    filters: [
      { key: "composable", label: "Composable" },
      { key: "hidden", label: "Hidden" },
    ],
    columns: [
      { key: "label", label: "Theme" },
      { key: "themeName", label: "Key" },
      { key: "description", label: "Description", kind: "long" },
      { key: "sortOrder", label: "Order", kind: "number" },
      { key: "composable", label: "Composable", kind: "bool" },
      { key: "hidden", label: "Hidden", kind: "bool" },
      { key: "updatedAt", label: "Updated", kind: "date" },
    ],
    defaultSort: "sortOrder",
  },
  featurerequests: {
    label: "Feature requests",
    group: "Platform",
    search: ["title", "description", "phone", "storeName"],
    filters: [{ key: "resolvedAt", label: "Status" }],
    columns: [
      { key: "title", label: "Title" },
      { key: "description", label: "Description", kind: "long" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "phone", label: "Phone", kind: "phone" },
      { key: "createdAt", label: "Created", kind: "date" },
      { key: "resolvedAt", label: "Status", kind: "resolved" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  contacts: {
    label: "Contacts",
    group: "Platform",
    search: ["storeName", "email", "phone", "message"],
    filters: [
      { key: "topic", label: "Topic" },
      { key: "resolvedAt", label: "Status" },
    ],
    columns: [
      { key: "storeName", label: "Store" },
      { key: "phone", label: "Phone", kind: "phone" },
      { key: "email", label: "Email", kind: "email" },
      { key: "topic", label: "Topic", kind: "badge" },
      { key: "message", label: "Message", kind: "long" },
      { key: "createdAt", label: "Received", kind: "date" },
      { key: "resolvedAt", label: "Status", kind: "resolved" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  adminactions: {
    label: "Admin log",
    group: "Platform",
    search: ["action", "reason", "by", "phone"],
    filters: [
      { key: "action", label: "Action" },
      { key: "by", label: "Admin" },
    ],
    columns: [
      { key: "createdAt", label: "When", kind: "date" },
      { key: "storeId", label: "Store", kind: "store" },
      { key: "action", label: "Action", kind: "badge" },
      { key: "reason", label: "Reason", kind: "long" },
      { key: "by", label: "By" },
    ],
    defaultSort: "createdAt",
    storeScoped: true,
  },
  otps: {
    label: "OTPs",
    group: "Platform",
    search: ["phoneNumber"],
    filters: [],
    columns: [
      { key: "phoneNumber", label: "Phone", kind: "phone" },
      { key: "createdAt", label: "Created", kind: "date" },
      { key: "expiresAt", label: "Expires", kind: "date" },
    ],
    defaultSort: "createdAt",
  },
} satisfies Record<string, SmolCollection>;

export type SmolCollectionName = keyof typeof SMOL_COLLECTIONS;

/** Collections ops can mark resolved (sets `resolvedAt`). */
export const SMOL_RESOLVABLE = new Set<SmolCollectionName>(["contacts", "featurerequests"]);

export const SMOL_ANNOUNCEMENT_TYPES = ["feature", "improvement", "fix", "notice"] as const;

export function isSmolCollection(name: string): name is SmolCollectionName {
  return Object.hasOwn(SMOL_COLLECTIONS, name);
}

export const ADMIN_ROLES = ["superadmin", "marketing"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/** Marketing contacts sellers: these store fields only, no buyer, order or billing data. */
export const MARKETING_STORE_FIELDS = new Set(["storeName", "domain", "email", "phone", "countryCode", "instagram", "credits.plan", "status", "logoUrl", "createdAt", "lastLoginAt", "tags"]);

export const storeUrl = (domain: string) => `https://${domain}.smolbusiness.in`;

const SENSITIVE_KEY = /secret|password|hash|token|enc$|^otp$/i;

/** ObjectIds → hex, Dates → ISO, secrets masked. OTP codes are masked too. */
export function toPlain<T>(value: T, collection?: string): T {
  // In these two, `tokens` is the theme's colours and fonts, not a secret.
  const themed = collection === "themes" || collection === "storelayoutrevisions";
  return JSON.parse(
    JSON.stringify(value, (key, v) =>
      (SENSITIVE_KEY.test(key) && !(themed && key === "tokens")) || (collection === "otps" && (key === "code" || key === "otpCode")) ? "••••" : v,
    ),
  ) as T;
}

/** `tel:` link for a stored number; a bare 10-digit number gets the country code, India by default. */
export function telHref(phone: string, countryCode?: unknown): string {
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  const cc = String(countryCode ?? "").replace(/\D/g, "") || "91";
  return `tel:+${digits.length === 10 ? cc : ""}${digits}`;
}

/** The backend scam scout's saved verdict on a store (`scamreviews`). */
export interface ScamReview {
  level?: "high" | "medium" | "clear";
  codes?: string[];
  reasons?: string[];
  firstFlaggedAt?: string | Date;
  reviewedAt?: string | Date;
  hold?: { at?: string | Date; codes?: string[]; pending?: boolean; by?: string; reason?: string };
}

/** Superadmins mark a store genuine with this tag; `verifiedAt` beside it says when, and the backend scout reads both. */
export const VERIFIED_TAG = "verified-ok";
/** Mirrors ALWAYS_SHOW in smolBusiness-backend src/services/risk/scamSignals.ts: signs the tag can't silence. */
const ALWAYS_SHOW = ["cancelled_after_payment", "paid_not_shipped", "banned_link"];

/** An admin's own pause reason, then the saved ones; a later verdict can blank those, so a paused store falls back to the signs that paused it. */
export const flagReasons = (review?: ScamReview | null): string[] => {
  const hold = review?.hold?.pending ? review.hold : null;
  const saved = review?.reasons ?? [];
  if (hold?.reason) return [hold.reason, ...saved];
  return saved.length ? saved : (hold?.codes ?? []).map((code) => code.replace(/_/g, " "));
};

export type FlagState = "paused" | "high" | "medium";

/** Why a store needs a person's look, or null when it doesn't. A pause always shows. */
export function flagState(ordersHeld: unknown, review?: ScamReview | null, verifiedAt?: string | Date | null): FlagState | null {
  if (ordersHeld === true) return "paused";
  if (!review || (review.level !== "high" && review.level !== "medium")) return null;
  // Marked genuine covers what the person saw: a later verdict flags the store again.
  const covered = !!verifiedAt && new Date(verifiedAt).getTime() >= new Date(review.reviewedAt ?? 0).getTime();
  if (covered && !review.codes?.some((code) => ALWAYS_SHOW.includes(code))) return null;
  return review.level;
}

export interface SmallSign {
  storeId: string;
  storeName?: string;
  signals: { code: string; detail: string; links?: { id: string; name: string; same: string[] }[] }[];
}

/** Stores that share details become one group; `why` lists what they share, then any other sign. */
export function groupSmallSigns(rows: SmallSign[]): { stores: SmallSign[]; why: string[] }[] {
  const byId = new Map(rows.map((row) => [row.storeId, row]));
  const seen = new Set<string>();
  return rows.flatMap((first) => {
    if (seen.has(first.storeId)) return [];
    seen.add(first.storeId);
    const stores = [first];
    // `stores` grows while it is walked, so links of links join too.
    for (const store of stores) {
      for (const link of store.signals.flatMap((signal) => signal.links ?? [])) {
        const other = byId.get(link.id);
        if (!other || seen.has(link.id)) continue;
        seen.add(link.id);
        stores.push(other);
      }
    }
    const shared = new Set<string>();
    const why = new Set<string>();
    for (const store of stores) {
      for (const { detail, links } of store.signals) {
        if (!links) why.add(stores.length > 1 ? `${store.storeName}: ${detail}` : detail);
        for (const link of links ?? []) {
          if (byId.has(link.id)) link.same.forEach((kind) => shared.add(kind));
          else why.add(`Same ${link.same.join(", ")} as ${link.name}`);
        }
      }
    }
    return [{ stores, why: [...(shared.size ? [`Same ${[...shared].join(", ")}`] : []), ...why] }];
  });
}

/** Free-form seller tags (SMOL-417): lowercase words, hyphens and spaces. */
export const normalizeTag = (tag: string) => tag.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 30);

export const canReadCollection = (role: AdminRole, name: SmolCollectionName) => role === "superadmin" || name === "stores";

/** The collection as `role` may see it: marketing gets only MARKETING_STORE_FIELDS to search, filter and show. */
export function visibleCollection(name: SmolCollectionName, role: AdminRole): SmolCollection {
  const def: SmolCollection = SMOL_COLLECTIONS[name];
  if (role === "superadmin") return def;
  const ok = (key: string) => MARKETING_STORE_FIELDS.has(key);
  return { ...def, search: def.search.filter(ok), filters: def.filters.filter((f) => ok(f.key)), columns: def.columns.filter((c) => ok(c.key)) };
}

/** ₹ per cycle. ponytail: mirrors smolBusiness-backend src/config/credits.ts PLANS; update both together. */
export const SMOL_PLAN_PRICES: Record<string, { monthly: number; annual: number }> = {
  free: { monthly: 0, annual: 0 },
  starter: { monthly: 299, annual: 2990 },
  growth: { monthly: 799, annual: 7990 },
  pro: { monthly: 1999, annual: 19990 },
};
/** Order lifecycle, in display order. `abandoned` is virtual: pending + stockReleased. */
export const SMOL_ORDER_STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "abandoned", "cancelled", "refunded"];
export const isAbandonedOrder = (order: Record<string, unknown>) => order.status === "pending" && order.stockReleased === true;

/** Backend ALLOWED_TRANSITIONS, for which buttons to offer; the backend still decides. */
export const SMOL_ORDER_NEXT: Record<string, string[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  cancelled: ["refunded"],
};

/** Backend LOW_BALANCE_THRESHOLD: at or below this a seller is warned. */
export const SMOL_LOW_BALANCE = 50;

export const SMOL_PLAN_ORDER = ["free", "starter", "growth", "pro"];

export type SmolInterval = "day" | "week" | "month";

/** Chart grouping for an inclusive span of `days`; daily is capped at ~13 months of points. */
export function chartInterval(days: number, requested: SmolInterval | "auto"): SmolInterval {
  if (requested === "auto") return days <= 45 ? "day" : days <= 210 ? "week" : "month";
  return requested === "day" && days > 400 ? "week" : requested;
}

/** Calendar dates are IST: SmolBusiness is an India-only platform. */
export const todayIST = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export function shiftDate(date: string, days = 0, months = 0): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months, d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const SMOL_PERIODS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "90d", label: "90D" },
  { key: "12m", label: "12M" },
  { key: "ytd", label: "YTD" },
  { key: "all", label: "All" },
] as const;
export type SmolPeriod = (typeof SMOL_PERIODS)[number]["key"] | "custom";

/** Period preset → inclusive IST date range. `all` has no lower bound. */
export function periodRange(period: string, custom: { from?: string; to?: string } = {}): { from?: string; to?: string } {
  const today = todayIST();
  switch (period) {
    case "today":
      return { from: today, to: today };
    case "7d":
      return { from: shiftDate(today, -6), to: today };
    case "30d":
      return { from: shiftDate(today, -29), to: today };
    case "90d":
      return { from: shiftDate(today, -89), to: today };
    case "12m":
      return { from: shiftDate(today, 1, -12), to: today };
    case "ytd":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "custom":
      return custom;
    default:
      return {};
  }
}

/** Bucket key for an IST calendar date: the day, its Monday, or its month. */
export function bucketOf(date: string, interval: SmolInterval): string {
  if (interval === "month") return date.slice(0, 7);
  if (interval === "day") return date;
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Every bucket key between two IST dates, so charts show gaps as zero. */
export function bucketKeys(from: string, to: string, interval: SmolInterval): string[] {
  const keys: string[] = [];
  const first = bucketOf(from, interval);
  const cursor = new Date(`${interval === "month" ? `${first}-01` : first}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    keys.push(cursor.toISOString().slice(0, interval === "month" ? 7 : 10));
    if (interval === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + (interval === "week" ? 7 : 1));
  }
  return keys;
}

/** Reads a dotted path ("customerInfo.phone") from a plain object. */
export function getPath(doc: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => (value as Record<string, unknown> | null)?.[key], doc);
}

export type SmolMediaRef = { r2: string } | { firebase: { bucket: string; path: string } };

const R2_KEY = String.raw`(?:products|payment-proofs|ig-imports)/[\w.-]+`;
const R2_IN_URL = new RegExp(String.raw`/api/upload/img/(${R2_KEY})`, "g");
const R2_BARE = new RegExp(`^${R2_KEY}$`);
const FIREBASE_URL = /firebasestorage\.googleapis\.com\/v0\/b\/([^/]+)\/o\/([^?#"'\s)]+)/g;

/** Every stored file a document points at: R2 proxy URLs, bare R2 keys (payment proofs), legacy Firebase URLs. */
export function mediaRefs(value: unknown, out = new Map<string, SmolMediaRef>()): Map<string, SmolMediaRef> {
  if (typeof value === "string") {
    if (R2_BARE.test(value)) out.set(`r2:${value}`, { r2: value });
    for (const [, key = ""] of value.matchAll(R2_IN_URL)) out.set(`r2:${key}`, { r2: key });
    for (const [, bucket = "", raw = ""] of value.matchAll(FIREBASE_URL)) {
      const path = decodeURIComponent(raw);
      out.set(`fb:${bucket}/${path}`, { firebase: { bucket, path } });
    }
  } else if (Array.isArray(value)) {
    for (const item of value) mediaRefs(item, out);
  } else if (value && typeof value === "object" && !(value instanceof Date) && !("_bsontype" in value)) {
    for (const item of Object.values(value)) mediaRefs(item, out);
  }
  return out;
}

/** Documents an admin can ask a seller for; same keys as the backend's KYC_DOCUMENTS (services/email/templates.ts). */
export const KYC_DOCUMENTS = {
  pan: "PAN card",
  driving_licence: "Driving licence",
  voter_id: "Voter ID",
  passport: "Passport",
  gst: "GST certificate",
  cheque: "Cancelled cheque",
  upi: "UPI app screenshot with name and UPI ID",
};
