import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { notFound } from "next/navigation";
import { ForbiddenError, NotFoundError, getCurrentUser, requireUser, type AuthUser } from "@/lib/auth";
import { smolDb } from "@/lib/smol-db";
import { cached } from "@/lib/memo-cache";
import { buildSubscriptionHistory, type SubBillingRow, type SubEventRow, type SubStoreRow } from "@/lib/smol-subscriptions";
import { groupSignups, type SignupRow } from "@/lib/smol-signups";
import {
  MARKETING_STORE_FIELDS,
  SMOL_COLLECTIONS,
  SMOL_LOW_BALANCE,
  SMOL_ORDER_STATUSES,
  SMOL_PLAN_PRICES,
  bucketKeys,
  canReadCollection,
  chartInterval,
  flagReasons,
  flagState,
  isAbandonedOrder,
  toPlain,
  visibleCollection,
  type AdminRole,
  type FlagState,
  type ScamReview,
  type SmolCollectionName,
  type SmolInterval,
} from "@/lib/smol-config";

const { ObjectId } = mongoose.mongo;
type Filter = mongoose.mongo.Filter<mongoose.mongo.Document>;

// Read-only by design: the only writes live in smol-admin.ts.

export type AdminUser = AuthUser & { role: AdminRole };

/** Any admin role passes; `"superadmin"` narrows it. Every /api/smol route calls this. */
export async function requireAdmin(only?: "superadmin"): Promise<AdminUser> {
  const user = await requireUser();
  if (!user.role || (only && user.role !== only)) throw new ForbiddenError("Not allowed for your role");
  return user as AdminUser;
}

/** Superadmin-only pages: anyone else gets a 404, same as a missing page. */
export async function requireSuperadminPage(): Promise<void> {
  if ((await getCurrentUser())?.role !== "superadmin") notFound();
}

/** Collection access for `user`, 403 otherwise. */
export function assertCanRead(user: AdminUser, name: SmolCollectionName): void {
  if (!canReadCollection(user.role, name)) throw new ForbiddenError("Not allowed for your role");
}

const MARKETING_PROJECTION = Object.fromEntries([...MARKETING_STORE_FIELDS].map((key) => [key, 1]));

const IST = "Asia/Kolkata";
const dayStart = (date: string) => new Date(`${date}T00:00:00.000+05:30`);
const dayEnd = (date: string) => new Date(`${date}T23:59:59.999+05:30`);
const istDate = (date: Date) => new Date(date.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isObjectId = (text: string) => /^[a-f\d]{24}$/i.test(text);

/** Filter values arrive as strings; match the string form and its bool/number/ObjectId twin. */
function looseValue(raw: string): unknown {
  if (raw === "(empty)") return { $in: [null, ""] };
  const variants: unknown[] = [raw];
  if (raw === "true" || raw === "false") variants.push(raw === "true");
  if (raw.trim() !== "" && !Number.isNaN(Number(raw))) variants.push(Number(raw));
  if (isObjectId(raw)) variants.push(new ObjectId(raw));
  return { $in: variants };
}

// A pending order whose reserved stock was released (checkout expired) is an abandoned cart, not an order.
const ABANDONED = { status: "pending", stockReleased: true };
const NOT_ABANDONED = { $nor: [ABANDONED] };
const isAbandoned = { $and: [{ $eq: ["$status", "pending"] }, { $eq: ["$stockReleased", true] }] };

/** Shows abandoned carts as such instead of "pending"; mutates rows fetched with `stockReleased`. */
function markAbandoned<T extends mongoose.mongo.Document[]>(rows: T): T {
  for (const row of rows) if (isAbandonedOrder(row)) row.status = "abandoned";
  return rows;
}

/** Orders get a virtual "abandoned" status; plain "pending" then means live pending orders only. */
function filterClause(name: SmolCollectionName, field: string, raw: string): Filter {
  if (name === "orders" && field === "status" && raw === "abandoned") return ABANDONED;
  if (name === "orders" && field === "status" && raw === "pending") return { status: "pending", stockReleased: { $ne: true } };
  // Missing resolvedAt (pre-feature docs) counts as open.
  if (field === "resolvedAt") return { resolvedAt: raw === "resolved" ? { $ne: null } : null };
  return { [field]: looseValue(raw) };
}

export const smolListQuery = z.object({
  q: z.string().trim().max(200).optional(),
  sort: z.string().max(80).optional(),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  storeId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** Extra exact-match filters as "field:value", restricted to the collection's declared filters. */
  f: z.union([z.string(), z.array(z.string()).max(20)]).optional(),
  /** Customer drill-down: orders placed with this phone. */
  phone: z.string().max(20).optional(),
});
export type SmolListQuery = z.infer<typeof smolListQuery>;

export async function listSmol(name: SmolCollectionName, query: SmolListQuery, role: AdminRole) {
  const def = visibleCollection(name, role);
  const db = await smolDb();
  const col = db.collection(name);

  const and: Filter[] = [];
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    const or: Filter[] = def.search.map((field) => ({ [field]: rx }));
    if (isObjectId(query.q)) or.push({ _id: new ObjectId(query.q) });
    and.push({ $or: or });
  }
  if (query.storeId && def.storeScoped) and.push({ storeId: new ObjectId(query.storeId) });
  if (query.phone && name === "orders") and.push({ "customerInfo.phone": query.phone });

  const allowedFilters = new Set<string>(def.filters.map((filter) => filter.key));
  for (const pair of [query.f ?? []].flat()) {
    const at = pair.indexOf(":");
    const field = pair.slice(0, at);
    if (at <= 0 || !allowedFilters.has(field)) continue;
    if (name === "stores" && field === "tags") {
      and.push({ _id: { $in: await db.collection("sellernotes").distinct("storeId", { tags: pair.slice(at + 1) }) } });
    } else {
      and.push(filterClause(name, field, pair.slice(at + 1)));
    }
  }
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = dayStart(query.from);
    if (query.to) range.$lte = dayEnd(query.to);
    and.push({ createdAt: range });
  }
  // Deleted sellers show only when asked for by status.
  if (name === "stores" && !and.some((clause) => "status" in clause)) and.push(LIVE_STORE);
  const filter: Filter = and.length ? { $and: and } : {};

  const sortable = new Set<string>(def.columns.map((column) => column.key));
  const sortKey = query.sort && sortable.has(query.sort) ? query.sort : def.defaultSort;
  const projection = Object.fromEntries(def.columns.map((column) => [column.key, 1]));
  if (name === "orders") projection.stockReleased = 1;

  const [rows, total] = await Promise.all([
    col
      .find(filter, { projection })
      .sort({ [sortKey]: query.dir === "asc" ? 1 : -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    col.countDocuments(filter),
  ]);

  return { rows: toPlain(name === "orders" ? markAbandoned(rows) : rows, name), total, page: query.page, limit: query.limit, sort: sortKey, dir: query.dir };
}

/** Dropdown options per declared filter, cached 5 min (the client also caches per session). */
export async function smolFilterOptions(name: SmolCollectionName, role: AdminRole) {
  const all = await cached(`options:${name}`, 5 * 60_000, () => loadFilterOptions(name));
  const keys = new Set(visibleCollection(name, role).filters.map((filter) => filter.key));
  return Object.fromEntries(Object.entries(all).filter(([key]) => keys.has(key)));
}

async function loadFilterOptions(name: SmolCollectionName) {
  const def = SMOL_COLLECTIONS[name];
  const col = (await smolDb()).collection(name);
  const entries = await Promise.all(
    def.filters.map(async ({ key }) => {
      if (name === "orders" && key === "status") return [key, SMOL_ORDER_STATUSES] as const;
      if (key === "resolvedAt") return [key, ["open", "resolved"]] as const;
      if (name === "stores" && key === "tags") return [key, ((await (await smolDb()).collection("sellernotes").distinct("tags")) as string[]).sort()] as const;
      const values = await col.distinct(key);
      const options = values
        .filter((v) => v !== null && v !== "" && typeof v !== "object")
        .map(String)
        .sort()
        .slice(0, 100);
      return [key, options] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export async function getSmolDoc(name: SmolCollectionName, id: string, role: AdminRole) {
  if (!isObjectId(id)) throw new NotFoundError("Record not found");
  const db = await smolDb();
  const marketing = role !== "superadmin";
  const doc = await db.collection(name).findOne({ _id: new ObjectId(id) }, marketing ? { projection: MARKETING_PROJECTION } : {});
  if (!doc) throw new NotFoundError("Record not found");
  // Notes and tags are internal context both roles read (SMOL-417).
  const notes = name === "stores" ? toPlain(await db.collection("sellernotes").findOne({ storeId: doc._id }, { projection: { _id: 0, tags: 1, notes: 1, verifiedAt: 1 } })) : undefined;
  if (marketing) return { doc: toPlain(doc, name), related: null, notes };

  // Seller: how much of everything they own. Customer: their orders.
  let related: Record<string, unknown> | null = null;
  if (name === "stores") {
    const scoped = Object.entries(SMOL_COLLECTIONS)
      .filter(([, def]) => "storeScoped" in def)
      .map(([key]) => key);
    const counts = await Promise.all(scoped.map((key) => db.collection(key).countDocuments({ storeId: doc._id })));
    const [revenue, usage] = await Promise.all([
      db
        .collection("orders")
        .aggregate([
          { $match: { storeId: doc._id } },
          {
            $group: {
              _id: null,
              total: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0] } },
              count: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] } },
              lastOrderAt: { $max: "$createdAt" },
            },
          },
        ])
        .next(),
      db
        .collection("credittransactions")
        .aggregate([
          { $match: { storeId: doc._id } },
          {
            $group: {
              _id: null,
              used: { $sum: { $cond: [{ $lt: ["$amount", 0] }, { $multiply: ["$amount", -1] }, 0] } },
              granted: { $sum: { $cond: [{ $gt: ["$amount", 0] }, "$amount", 0] } },
            },
          },
        ])
        .next(),
    ]);
    const subs = await loadSubscriptionHistory(new Date(), doc._id as mongoose.mongo.ObjectId);
    related = {
      // Plan timeline: signups, renewals, plan changes, cancels and admin changes, newest first.
      subscriptionTimeline: subs.activity,
      counts: Object.fromEntries(scoped.map((key, index) => [key, counts[index]])),
      paidRevenue: revenue?.total ?? 0,
      paidOrders: revenue?.count ?? 0,
      lastOrderAt: revenue?.lastOrderAt ?? null,
      creditsUsed: usage?.used ?? 0,
      creditsGranted: usage?.granted ?? 0,
    };
  } else if (name === "customers" && doc.phone) {
    const orders = await db
      .collection("orders")
      .find({ storeId: doc.storeId, "customerInfo.phone": doc.phone })
      .project({ orderNumber: 1, totalAmount: 1, status: 1, paymentStatus: 1, stockReleased: 1, createdAt: 1 })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    related = { orders: markAbandoned(orders) };
  } else if (name === "orders") {
    const store = await db.collection("stores").findOne({ _id: doc.storeId }, { projection: { "paymentConfig.upi.vpa": 1, "paymentConfig.upi.payeeName": 1 } });
    related = { upi: store?.paymentConfig?.upi ?? null };
  } else if (name === "reviews" && doc.productId) {
    related = { product: await db.collection("products").findOne({ _id: doc.productId }, { projection: { name: 1, primaryImage: 1, images: { $slice: 1 } } }) };
  } else if (name === "coupons") {
    const ids = [doc.productIds, doc.excludeProductIds].flatMap((list) => (Array.isArray(list) ? list.slice(0, 50) : []));
    related = { products: ids.length ? await db.collection("products").find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray() : [] };
  }

  const review = name === "stores" ? toPlain(await db.collection("scamreviews").findOne({ storeId: doc._id }, { projection: { _id: 0, storeId: 0 } })) : undefined;
  return { doc: toPlain(doc, name), related: toPlain(related), notes, review };
}

const SUB_STORE_FIELDS = Object.fromEntries(
  ["plan", "subscriptionId", "subscriptionStatus", "subscriptionProvider", "billingCycle", "cancelAtPeriodEnd", "currentPeriodEnd", "subscriptionTermEnd"].map((key) => [`credits.${key}`, 1]),
);

/** Subscription billing orders + backend subscriptionevents, for every seller or one. */
// ponytail: reads all subscription history each time (small: one row per payment); window it once that's slow.
async function loadSubscriptionHistory(now: Date, storeId?: mongoose.mongo.ObjectId) {
  const db = await smolDb();
  const match = storeId ? { storeId } : {};
  const [rows, events] = await Promise.all([
    db
      .collection("billingorders")
      .find({ ...match, kind: "subscription" }, { projection: { storeId: 1, planKey: 1, billingCycle: 1, amount: 1, gatewayOrderId: 1, gatewayPaymentId: 1, status: 1, createdAt: 1 } })
      .toArray(),
    db.collection("subscriptionevents").find(match).toArray(),
  ]);
  const ids = [...new Set([...rows, ...events].map((row) => String(row.storeId)))].filter(isObjectId);
  const stores = await db
    .collection("stores")
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { projection: { storeName: 1, ...SUB_STORE_FIELDS } })
    .toArray();
  const plain = <T>(list: mongoose.mongo.Document[]) => list.map((row) => ({ ...row, storeId: String(row.storeId) }) as T);
  const history = buildSubscriptionHistory(
    plain<SubBillingRow>(rows),
    plain<SubEventRow>(events),
    stores.map((store) => ({ storeId: String(store._id), name: store.storeName, credits: store.credits }) as SubStoreRow),
    now,
  );
  const names = new Map(stores.map((store) => [String(store._id), store.storeName as string | undefined]));
  return { ...history, activity: history.activity.map((row) => ({ ...row, name: names.get(row.storeId) })) };
}

const FLAG_ORDER: Record<FlagState, number> = { paused: 0, high: 1, medium: 2 };
const flaggedAt = (review: ScamReview | null) => new Date(review?.hold?.pending ? (review.hold.at ?? 0) : (review?.firstFlaggedAt ?? review?.reviewedAt ?? 0)).getTime();

/** Live stores waiting for a person: orders paused by the scam check, or flagged by the scout. */
async function loadFlagged() {
  const db = await smolDb();
  const reviews = await db.collection("scamreviews").find({ $or: [{ level: { $in: ["high", "medium"] } }, { "hold.pending": true }] }).toArray();
  const stores = await db
    .collection("stores")
    .find(
      { status: { $nin: ["deleted", "disabled"] }, $or: [{ _id: { $in: reviews.map((r) => r.storeId) } }, { ordersHeld: true }] },
      { projection: { storeName: 1, domain: 1, email: 1, phone: 1, countryCode: 1, instagram: 1, "paymentConfig.upi.vpa": 1, createdAt: 1, ordersHeld: 1 } },
    )
    .toArray();
  const notes = await db.collection("sellernotes").find({ storeId: { $in: stores.map((s) => s._id) } }, { projection: { storeId: 1, verifiedAt: 1 } }).toArray();
  const reviewBy = new Map(reviews.map((r) => [String(r.storeId), r as unknown as ScamReview]));
  const verifiedBy = new Map(notes.map((n) => [String(n.storeId), n.verifiedAt as Date | undefined]));
  return stores
    .flatMap((store) => {
      const review = reviewBy.get(String(store._id)) ?? null;
      const state = flagState(store.ordersHeld, review, verifiedBy.get(String(store._id)));
      return state ? [{ store, state, review }] : [];
    })
    .sort((a, b) => FLAG_ORDER[a.state] - FLAG_ORDER[b.state] || flaggedAt(b.review) - flaggedAt(a.review));
}

/** Flagged stores with what a reviewer needs at a glance: reasons, order counts and the priciest products. */
export async function flaggedStores() {
  const db = await smolDb();
  const flagged = await loadFlagged();
  const match = { $match: { storeId: { $in: flagged.map((f) => f.store._id) } } };
  const [orders, products] = await Promise.all([
    db
      .collection("orders")
      .aggregate([match, { $group: { _id: "$storeId", orders: { $sum: { $cond: [isAbandoned, 0, 1] } }, paid: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] } } } }])
      .toArray(),
    db
      .collection("products")
      .aggregate([
        match,
        { $sort: { price: -1 } },
        { $group: { _id: "$storeId", count: { $sum: 1 }, items: { $push: { name: "$name", price: "$price", image: { $ifNull: ["$primaryImage", { $arrayElemAt: ["$images", 0] }] } } } } },
        { $set: { items: { $slice: ["$items", 6] } } },
      ])
      .toArray(),
  ]);
  const ordersBy = new Map(orders.map((row) => [String(row._id), row]));
  const productsBy = new Map(products.map((row) => [String(row._id), row]));
  return toPlain(
    flagged.map(({ store, state, review }) => {
      const id = String(store._id);
      return {
        ...store,
        _id: id,
        state,
        reasons: flagReasons(review),
        flaggedAt: flaggedAt(review) || null,
        orders: num(ordersBy.get(id)?.orders),
        paidOrders: num(ordersBy.get(id)?.paid),
        productCount: num(productsBy.get(id)?.count),
        products: (productsBy.get(id)?.items ?? []) as { name?: string; price?: number; image?: string }[],
      };
    }),
  );
}

/** Sidebar counts + seller names, loaded once per shell mount and cached 60s. */
export async function smolMeta(role: AdminRole) {
  const meta = await cached("meta", 60_000, loadMeta);
  return role === "superadmin" ? meta : { ...meta, counts: { stores: meta.counts.stores } };
}

async function loadMeta() {
  const db = await smolDb();
  const names = Object.keys(SMOL_COLLECTIONS) as SmolCollectionName[];
  const [counts, stores, flagged] = await Promise.all([
    Promise.all(names.map((name) => name === "stores" ? db.collection(name).countDocuments(LIVE_STORE) : db.collection(name).estimatedDocumentCount())),
    db.collection("stores").find({}, { projection: { storeName: 1, domain: 1 } }).sort({ storeName: 1 }).toArray(),
    loadFlagged(),
  ]);
  return toPlain({
    counts: { ...Object.fromEntries(names.map((name, index) => [name, counts[index]])), flagged: flagged.length } as Record<string, number>,
    stores: stores.map((store) => ({ id: store._id, name: store.storeName ?? store.domain ?? "Unnamed", domain: store.domain ?? "" })),
  });
}

export const smolIntelQuery = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    interval: z.enum(["auto", "day", "week", "month"]).default("auto"),
    /** "1" bypasses the cache (refresh button). */
    fresh: z.enum(["0", "1"]).default("0"),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from must be on or before to", path: ["from"] });
export type SmolIntelQuery = z.infer<typeof smolIntelQuery>;

const DAY_MS = 86_400_000;
/** Seller logins are only recorded from this IST date. */
const LOGIN_TRACKED_FROM = "2026-12-09";

/** Mongo expression producing the same keys as bucketOf. */
function bucketExpr(field: string, interval: SmolInterval) {
  if (interval === "month") return { $dateToString: { date: field, format: "%Y-%m", timezone: IST } };
  const date =
    interval === "week" ? { $dateTrunc: { date: field, unit: "week", startOfWeek: "monday", timezone: IST } } : field;
  return { $dateToString: { date, format: "%Y-%m-%d", timezone: IST } };
}

type Doc = mongoose.mongo.Document;
const num = (value: unknown) => (typeof value === "number" ? value : 0);

const INTEL_TTL_MS = 60_000;
const LEADERBOARD = 50;
const LIVE_STORE = { status: { $ne: "deleted" } };
const STORE_CARD = { storeName: 1, domain: 1, status: 1, createdAt: 1, "credits.plan": 1, "credits.balance": 1 };

/** Stores created in the period by signup source, and how many ever paid for a plan (SMOL-464). */
export function smolSignups({ from, to, fresh }: SmolIntelQuery) {
  return cached(`signups:${from}:${to}`, INTEL_TTL_MS, () => loadSignups(from, to), fresh === "1");
}
export type SmolSignups = Awaited<ReturnType<typeof loadSignups>>;

async function loadSignups(from?: string, to?: string) {
  const db = await smolDb();
  const createdAt = { ...(from && { $gte: dayStart(from) }), ...(to && { $lte: dayEnd(to) }) };
  const [stores, payers] = await Promise.all([
    db
      .collection("stores")
      .find({ ...LIVE_STORE, ...(from || to ? { createdAt } : {}) }, { projection: { "signupSource.channel": 1, "signupSource.landingPage": 1, "signupSource.utmCampaign": 1 } })
      .toArray(),
    db.collection("billingorders").distinct("storeId", { kind: "subscription", status: "paid" }),
  ]);
  const paid = new Set(payers.map(String));
  const rows: SignupRow[] = stores.map((store) => ({ signupSource: store.signupSource, paid: paid.has(String(store._id)) }));
  return { channel: groupSignups(rows, "channel"), page: groupSignups(rows, "page"), campaign: groupSignups(rows, "campaign") };
}

/** Period intel (inclusive IST dates) vs the previous equal window, cached briefly per query. */
export function smolIntel({ fresh, ...query }: SmolIntelQuery) {
  return cached(`intel:${JSON.stringify(query)}`, INTEL_TTL_MS, () => loadIntel(query), fresh === "1");
}

async function loadIntel(query: Omit<SmolIntelQuery, "fresh">) {
  const db = await smolDb();
  const stores = db.collection("stores");
  const now = new Date();

  const to = query.to ?? istDate(now);
  const first = query.from ? null : await stores.find(LIVE_STORE, { projection: { createdAt: 1 } }).sort({ createdAt: 1 }).limit(1).next();
  const from = query.from ?? istDate(first?.createdAt ?? now);
  const start = dayStart(from);
  const end = dayEnd(to);
  const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY_MS));
  const interval = chartInterval(days, query.interval);
  const compare = Boolean(query.from);
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(start.getTime() - days * DAY_MS);

  // One $facet aggregate per collection: a handful of round trips instead of dozens.
  const window = (a: Date, b: Date) => ({ createdAt: { $gte: a, $lte: b } });
  const scan = { $match: window(compare ? prevStart : start, end) };
  const cur = { $match: window(start, end) };
  const prev = { $match: window(prevStart, prevEnd) };
  const live = { $match: NOT_ABANDONED };
  const spentOnly = { $match: { amount: { $lt: 0 } } };
  const paidOnly = { $match: { status: "paid" } };
  const isPaid = { $eq: ["$paymentStatus", "paid"] };
  const spent = { $multiply: ["$amount", -1] };
  const bucket = bucketExpr("$createdAt", interval);

  const orderTotals = [
    {
      $group: {
        _id: null,
        orders: { $sum: { $cond: [isAbandoned, 0, 1] } },
        abandoned: { $sum: { $cond: [isAbandoned, 1, 0] } },
        paidOrders: { $sum: { $cond: [isPaid, 1, 0] } },
        gmv: { $sum: { $cond: [isPaid, "$totalAmount", 0] } },
        cod: { $sum: { $cond: [{ $and: [{ $eq: ["$paymentInfo.method", "cod"] }, { $not: [isAbandoned] }] }, 1, 0] } },
        sellers: { $addToSet: { $cond: [isAbandoned, "$$REMOVE", "$storeId"] } },
        sellingStores: { $addToSet: { $cond: [isPaid, "$storeId", "$$REMOVE"] } },
      },
    },
    { $set: { activeSellers: { $size: "$sellers" } } },
  ];
  const creditTotals = [
    {
      $group: {
        _id: null,
        used: { $sum: { $cond: [{ $lt: ["$amount", 0] }, spent, 0] } },
        granted: { $sum: { $cond: [{ $gt: ["$amount", 0] }, "$amount", 0] } },
      },
    },
  ];
  const billingTotals = [
    paidOnly,
    {
      $group: {
        _id: null,
        revenue: { $sum: "$amount" },
        credits: { $sum: "$creditsToGrant" },
        purchases: { $sum: 1 },
        packRevenue: { $sum: { $cond: [{ $eq: ["$kind", "pack"] }, "$amount", 0] } },
        subscriptionRevenue: { $sum: { $cond: [{ $eq: ["$kind", "subscription"] }, "$amount", 0] } },
      },
    },
  ];

  const soon = new Date(now.getTime() + 7 * DAY_MS);
  const unlimitedNow = { "unlimited.enabled": true, $or: [{ "unlimited.until": null }, { "unlimited.until": { $gt: now } }] };
  const lowBalance = { $match: { "credits.balance": { $lte: SMOL_LOW_BALANCE }, $nor: [unlimitedNow] } };
  const expiresAt = { $ifNull: ["$expiresAt", null] };

  const [o, l, b, c, st, openContacts, openRequests, recentOrders, subs, journeyStores, productStores, paidStores] = await Promise.all([
    db
      .collection("orders")
      .aggregate([
        scan,
        {
          $facet: {
            current: [cur, ...orderTotals],
            previous: [prev, ...orderTotals],
            series: [
              cur,
              live,
              {
                $group: {
                  _id: bucket,
                  orders: { $sum: 1 },
                  paidOrders: { $sum: { $cond: [isPaid, 1, 0] } },
                  gmv: { $sum: { $cond: [isPaid, "$totalAmount", 0] } },
                  sellingStores: { $addToSet: { $cond: [isPaid, "$storeId", "$$REMOVE"] } },
                },
              },
            ],
            byStore: [
              cur,
              live,
              {
                $group: {
                  _id: "$storeId",
                  orders: { $sum: 1 },
                  paidOrders: { $sum: { $cond: [isPaid, 1, 0] } },
                  gmv: { $sum: { $cond: [isPaid, "$totalAmount", 0] } },
                  lastOrderAt: { $max: "$createdAt" },
                },
              },
              { $sort: { gmv: -1, orders: -1 } },
              { $limit: LEADERBOARD },
              { $lookup: { from: "stores", localField: "_id", foreignField: "_id", as: "store", pipeline: [{ $project: STORE_CARD }] } },
              { $unwind: "$store" },
              { $match: { "store.status": { $ne: "deleted" } } },
            ],
            topProducts: [
              cur,
              { $match: { paymentStatus: "paid" } },
              { $unwind: "$items" },
              {
                $group: {
                  _id: "$items.productId",
                  name: { $first: "$items.name" },
                  storeId: { $first: "$storeId" },
                  quantity: { $sum: "$items.quantity" },
                  revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
                },
              },
              { $sort: { revenue: -1 } },
              { $limit: 10 },
            ],
            byStatus: [cur, { $group: { _id: { $cond: [isAbandoned, "abandoned", "$status"] }, count: { $sum: 1 } } }],
            byMethod: [
              cur,
              live,
              {
                $group: {
                  _id: "$paymentInfo.method",
                  count: { $sum: 1 },
                  gmv: { $sum: { $cond: [isPaid, "$totalAmount", 0] } },
                },
              },
              { $sort: { count: -1 } },
            ],
          },
        },
      ])
      .next(),
    db
      .collection("credittransactions")
      .aggregate([
        scan,
        {
          $facet: {
            current: [cur, ...creditTotals],
            previous: [prev, ...creditTotals],
            series: [cur, spentOnly, { $group: { _id: bucket, creditsUsed: { $sum: spent } } }],
            byStore: [cur, spentOnly, { $group: { _id: "$storeId", used: { $sum: spent } } }],
            byAction: [
              cur,
              spentOnly,
              { $group: { _id: { $ifNull: ["$metadata.action", "$type"] }, credits: { $sum: spent } } },
              { $sort: { credits: -1 } },
            ],
          },
        },
      ])
      .next(),
    db
      .collection("billingorders")
      .aggregate([
        scan,
        {
          $facet: {
            current: [cur, ...billingTotals],
            previous: [prev, ...billingTotals],
            series: [
              cur,
              paidOnly,
              { $group: { _id: bucket, billingRevenue: { $sum: "$amount" }, creditsBought: { $sum: "$creditsToGrant" } } },
            ],
          },
        },
      ])
      .next(),
    db
      .collection("customers")
      .aggregate([scan, { $facet: { current: [cur, { $count: "n" }], previous: [prev, { $count: "n" }] } }])
      .next(),
    stores
      .aggregate([
        { $match: LIVE_STORE },
        {
          $facet: {
            total: [{ $count: "n" }],
            plans: [{ $group: { _id: { $ifNull: ["$credits.plan", "free"] }, count: { $sum: 1 } } }],
            outstanding: [{ $group: { _id: null, total: { $sum: "$credits.balance" } } }],
            lots: [
              { $unwind: "$credits.lots" },
              { $replaceWith: "$credits.lots" },
              { $match: { remaining: { $gt: 0 }, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] } },
              {
                $group: {
                  _id: { $switch: { branches: [{ case: { $in: ["$source", ["plan", "pack"]] }, then: "$source" }], default: "free" } },
                  remaining: { $sum: "$remaining" },
                  expiring: { $sum: { $cond: [{ $and: [{ $ne: [expiresAt, null] }, { $lte: [expiresAt, soon] }] }, "$remaining", 0] } },
                },
              },
            ],
            // ponytail: returns every paying seller; paginate once there are thousands.
            subscribers: [
              { $match: { "credits.plan": { $nin: [null, "free"] }, "credits.subscriptionStatus": { $in: ["active", "past_due"] } } },
              { $project: { storeName: 1, credits: 1 } },
              { $project: { "credits.lots": 0 } },
            ],
            lowBalanceCount: [lowBalance, { $count: "n" }],
            lowBalance: [lowBalance, { $sort: { "credits.balance": 1 } }, { $limit: 20 }, { $project: STORE_CARD }],
            joinedCurrent: [cur, { $count: "n" }],
            joinedPrevious: [prev, { $count: "n" }],
            series: [cur, { $group: { _id: bucket, newSellers: { $sum: 1 } } }],
            recent: [{ $sort: { createdAt: -1 } }, { $limit: 6 }, { $project: STORE_CARD }],
          },
        },
      ])
      .next(),
    // Same meaning as the lists' "open" filter: no resolvedAt.
    db.collection("contacts").countDocuments({ resolvedAt: null }),
    db.collection("featurerequests").countDocuments({ resolvedAt: null }),
    db
      .collection("orders")
      .find(NOT_ABANDONED, {
        projection: {
          orderNumber: 1,
          storeId: 1,
          totalAmount: 1,
          status: 1,
          paymentStatus: 1,
          createdAt: 1,
          "customerInfo.firstName": 1,
          "customerInfo.lastName": 1,
        },
      })
      .sort({ createdAt: -1 })
      .limit(8)
      .toArray(),
    loadSubscriptionHistory(now),
    // ponytail: whole-collection scans for the seller journey; precompute per store once there are thousands of sellers.
    stores.find(LIVE_STORE, { projection: { ...STORE_CARD, lastLoginAt: 1 } }).toArray(),
    db.collection("products").distinct("storeId"),
    db.collection("orders").aggregate([{ $match: { paymentStatus: "paid" } }, { $group: { _id: "$storeId", at: { $min: "$createdAt" } } }]).toArray(),
  ]);

  const first1 = (rows: unknown) => (rows as Doc[] | undefined)?.[0];
  const totals = (which: "current" | "previous") => {
    const ord = first1(o?.[which]);
    const cred = first1(l?.[which]);
    const bill = first1(b?.[which]);
    return {
      orders: num(ord?.orders),
      paidOrders: num(ord?.paidOrders),
      gmv: num(ord?.gmv),
      codOrders: num(ord?.cod),
      abandoned: num(ord?.abandoned),
      activeSellers: num(ord?.activeSellers),
      billingRevenue: num(bill?.revenue),
      packRevenue: num(bill?.packRevenue),
      subscriptionRevenue: num(bill?.subscriptionRevenue),
      creditsBought: num(bill?.credits),
      purchases: num(bill?.purchases),
      creditsUsed: num(cred?.used),
      creditsGranted: num(cred?.granted),
      newCustomers: num(first1(c?.[which])?.n),
      newSellers: num(first1(st?.[which === "current" ? "joinedCurrent" : "joinedPrevious"])?.n),
    };
  };

  // Point-in-time: subscriptions and live (unexpired) credit lots.
  const credits = { outstanding: num(first1(st?.outstanding)?.total), free: 0, plan: 0, pack: 0, expiring7d: 0 };
  for (const lot of (st?.lots ?? []) as Doc[]) {
    credits[lot._id as "free" | "plan" | "pack"] += num(lot.remaining);
    credits.expiring7d += num(lot.expiring);
  }
  let mrr = 0;
  const subscribers = ((st?.subscribers ?? []) as Doc[]).map((store) => {
    const cr = store.credits ?? {};
    // No gateway subscription id = plan set by hand (beta/comp), not revenue.
    const billed = Boolean(cr.subscriptionId);
    const price = SMOL_PLAN_PRICES[cr.plan] ?? { monthly: 0, annual: 0 };
    if (billed) mrr += cr.billingCycle === "annual" ? price.annual / 12 : price.monthly;
    return {
      storeId: store._id,
      name: store.storeName as string | undefined,
      plan: String(cr.plan),
      cycle: String(cr.billingCycle ?? "monthly"),
      status: cr.subscriptionStatus as string | undefined,
      billed,
      cancelAtPeriodEnd: Boolean(cr.cancelAtPeriodEnd),
      currentPeriodEnd: cr.currentPeriodEnd as Date | undefined,
    };
  });

  // Leaderboard: top sellers by GMV, topped up with the newest zero-order sellers so small platforms list everyone.
  const usageByStore = new Map(((l?.byStore ?? []) as Doc[]).map((row) => [String(row._id), num(row.used)]));
  const ranked = (o?.byStore ?? []) as Doc[];
  const idle =
    ranked.length < LEADERBOARD
      ? await stores
          .find({ ...LIVE_STORE, _id: { $nin: ranked.map((row) => row._id) } }, { projection: STORE_CARD })
          .sort({ createdAt: -1 })
          .limit(LEADERBOARD - ranked.length)
          .toArray()
      : [];
  const sellers = [...ranked.map((row) => ({ ...row, store: row.store as Doc })), ...idle.map((store) => ({ _id: store._id, store }))].map(
    (row: Doc) => ({
      storeId: row._id,
      name: String(row.store.storeName ?? row.store.domain ?? "Unnamed"),
      domain: row.store.domain as string | undefined,
      status: String(row.store.status ?? "active"),
      plan: String(row.store.credits?.plan ?? "free"),
      balance: num(row.store.credits?.balance),
      joinedAt: row.store.createdAt as Date | undefined,
      orders: num(row.orders),
      paidOrders: num(row.paidOrders),
      gmv: num(row.gmv),
      lastOrderAt: (row.lastOrderAt as Date | undefined) ?? null,
      creditsUsed: usageByStore.get(String(row._id)) ?? 0,
    }),
  );

  // Deleted sellers never count as sellers that sold.
  const liveIds = new Set(journeyStores.map((store) => String(store._id)));
  for (const row of (o?.series ?? []) as Doc[]) row.sellingStores = (row.sellingStores as unknown[]).filter((id) => liveIds.has(String(id))).length;

  const series = new Map(
    bucketKeys(from, to, interval).map((key) => [
      key,
      { key, orders: 0, paidOrders: 0, gmv: 0, sellingStores: 0, newSellers: 0, creditsUsed: 0, billingRevenue: 0, creditsBought: 0, mrr: 0, subscribers: 0 },
    ]),
  );
  for (const rows of [o?.series, l?.series, b?.series, st?.series] as (Doc[] | undefined)[]) {
    for (const { _id, ...values } of rows ?? []) {
      const point = series.get(String(_id));
      if (point) Object.assign(point, values);
    }
  }
  // MRR and paying subscribers as they stood at the end of each bucket.
  const keys = [...series.keys()];
  const bucketStart = (key: string) => dayStart(key.length === 7 ? `${key}-01` : key);
  keys.forEach((key, index) => {
    const at = index + 1 < keys.length ? new Date(bucketStart(keys[index + 1]!).getTime() - 1) : new Date(Math.min(end.getTime(), now.getTime()));
    Object.assign(series.get(key)!, { mrr: subs.mrrAt(at), subscribers: subs.subscribersAt(at) });
  });
  const inWindow = (at: Date) => at >= start && at <= end;
  const periodActivity = subs.activity.filter((row) => inWindow(row.at));

  const card = (store: Doc) => ({
    storeId: store._id,
    name: store.storeName as string | undefined,
    domain: store.domain as string | undefined,
    plan: String(store.credits?.plan ?? "free"),
    balance: num(store.credits?.balance),
    joinedAt: store.createdAt as Date | undefined,
  });

  // Seller journey: signed up → added a product → got a paid order → on a paid plan, all-time and for this period's signups.
  const hasProducts = new Set(productStores.map(String));
  const firstSale = new Map(paidStores.map((row) => [String(row._id), new Date(row.at)]));
  const STUCK_AFTER_MS = 3 * DAY_MS;
  const STEPS: ((store: Doc) => boolean)[] = [
    () => true,
    (store) => hasProducts.has(String(store._id)),
    (store) => firstSale.has(String(store._id)),
    (store) => (store.credits?.plan ?? "free") !== "free",
  ];
  const funnel = (list: Doc[]) => STEPS.map((step) => list.filter(step).length);
  const newestFirst = (a: Doc, b: Doc) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  const settled = journeyStores.filter((store) => now.getTime() - new Date(store.createdAt).getTime() > STUCK_AFTER_MS).sort(newestFirst);
  const noProducts = settled.filter((store) => !hasProducts.has(String(store._id)));
  const noOrders = settled.filter((store) => hasProducts.has(String(store._id)) && !firstSale.has(String(store._id)));
  const ids = (rows: unknown) => new Set(((first1(rows)?.sellingStores ?? []) as unknown[]).map(String).filter((id) => liveIds.has(id)));
  const sellingNow = ids(o?.current);
  const sellingBefore = ids(o?.previous);
  const activation = (a: Date, b: Date) => {
    const joined = journeyStores.filter((store) => new Date(store.createdAt) >= a && new Date(store.createdAt) <= b);
    const days = joined
      .filter((store) => firstSale.has(String(store._id)))
      .map((store) => (firstSale.get(String(store._id))!.getTime() - new Date(store.createdAt).getTime()) / DAY_MS)
      .sort((x, y) => x - y);
    return { joined: joined.length, sold: days.length, medianDays: days.length ? Math.max(0, Math.round(days[Math.floor(days.length / 2)]!)) : null };
  };
  const before = journeyStores.filter((store) => new Date(store.createdAt) < start);
  const outcomes = {
    sellingStores: sellingNow.size,
    sellingStoresBefore: compare ? sellingBefore.size : null,
    // Of the sellers who joined before this period, how many opened their dashboard since it began (only the last login is stored).
    retention: {
      base: before.length,
      kept: before.filter((store) => new Date(store.lastLoginAt ?? 0) >= start).length,
      since: start < dayStart(LOGIN_TRACKED_FROM) ? LOGIN_TRACKED_FROM : null,
    },
    activation: activation(start, end),
    activationBefore: compare ? activation(prevStart, prevEnd) : null,
  };
  const journey = {
    all: funnel(journeyStores),
    cohort: funnel(journeyStores.filter((store) => inWindow(new Date(store.createdAt)))),
    noProductsCount: noProducts.length,
    noOrdersCount: noOrders.length,
    noProducts: noProducts.slice(0, 20).map(card),
    noOrders: noOrders.slice(0, 20).map(card),
  };

  return toPlain({
    generatedAt: now,
    journey,
    outcomes,
    range: { from, to, interval, compare, prevFrom: istDate(prevStart), prevTo: istDate(prevEnd) },
    current: totals("current"),
    previous: compare ? totals("previous") : null,
    series: [...series.values()],
    totalSellers: num(first1(st?.total)?.n),
    subscriptions: {
      paid: subscribers.filter((s) => s.billed).length,
      comped: subscribers.filter((s) => !s.billed).length,
      pastDue: subscribers.filter((s) => s.status === "past_due").length,
      cancelling: subscribers.filter((s) => s.cancelAtPeriodEnd).length,
      mrr: Math.round(mrr),
      committedMrr: subs.committedMrr,
      atRiskMrr: subs.atRiskMrr,
      period: subs.period(start, end),
      previousPeriod: compare ? subs.period(prevStart, prevEnd) : null,
      // Recent: everything but renewals; renewals get their own history list.
      recent: periodActivity.filter((row) => row.kind !== "renewed" && row.kind !== "renewal_failed").slice(0, 50),
      renewals: periodActivity.filter((row) => row.kind === "renewed" || row.kind === "renewal_failed").slice(0, 50),
      dueSoon: subs.dueSoon,
      plans: ((st?.plans ?? []) as Doc[]).map((row) => ({ plan: String(row._id), count: num(row.count) })),
      list: subscribers,
    },
    credits,
    sellers,
    topProducts: ((o?.topProducts ?? []) as Doc[]).map((row) => ({
      productId: row._id,
      name: String(row.name ?? ""),
      storeId: row.storeId,
      quantity: num(row.quantity),
      revenue: num(row.revenue),
    })),
    byStatus: ((o?.byStatus ?? []) as Doc[]).map((row) => ({ status: String(row._id ?? "unknown"), count: num(row.count) })),
    byMethod: ((o?.byMethod ?? []) as Doc[]).map((row) => ({
      method: String(row._id ?? "unknown"),
      count: num(row.count),
      gmv: num(row.gmv),
    })),
    usageByAction: ((l?.byAction ?? []) as Doc[]).map((row) => ({ action: String(row._id ?? "other"), credits: num(row.credits) })),
    attention: {
      openContacts,
      openRequests,
      lowBalanceCount: num(first1(st?.lowBalanceCount)?.n),
      lowBalance: ((st?.lowBalance ?? []) as Doc[]).map(card),
    },
    recentOrders,
    recentSellers: ((st?.recent ?? []) as Doc[]).map(card),
  });
}
export type SmolIntel = Awaited<ReturnType<typeof loadIntel>>;

