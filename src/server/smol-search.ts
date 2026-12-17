import "server-only";
import { z } from "zod";
import { cached } from "@/lib/memo-cache";
import { livePath } from "@/lib/content";
import { shiftDate, todayIST } from "@/lib/smol-config";
import { hog, posthogConfigured } from "@/server/smol-posthog";

// Per-page performance of smolbusiness.in content: Google Search Console (clicks, ranking, search terms) + PostHog (views, locations).

const SITE = "sc-domain:smolbusiness.in";
const ORIGIN = "https://smolbusiness.in";
const TTL_MS = 30 * 60_000;
const TIMEOUT_MS = 20_000;
// Search Console data settles about 2 days late, so windows end there.
const GSC_LAG_DAYS = 2;

export const contentPerformanceQuery = z.object({
  kind: z.enum(["blog", "landing"]),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(140),
  days: z.enum(["28", "90"]).default("28"),
  fresh: z.enum(["0", "1"]).default("0"),
});
export type ContentPerformanceQuery = z.infer<typeof contentPerformanceQuery>;

export const searchConsoleConfigured = () => Boolean(process.env.GSC_CLIENT_ID && process.env.GSC_CLIENT_SECRET && process.env.GSC_REFRESH_TOKEN);

let token: { value: string; until: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && Date.now() < token.until) return token.value;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.GSC_CLIENT_ID ?? "",
      client_secret: process.env.GSC_CLIENT_SECRET ?? "",
      refresh_token: process.env.GSC_REFRESH_TOKEN ?? "",
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Search Console sign-in failed (${response.status})`);
  const json = (await response.json()) as { access_token: string; expires_in: number };
  token = { value: json.access_token, until: Date.now() + (json.expires_in - 60) * 1000 };
  return token.value;
}

type GscRow = { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number };

async function gsc(body: Record<string, unknown>): Promise<GscRow[]> {
  const response = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "web", dataState: "final", ...body }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Search Console query failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  return ((await response.json()) as { rows?: GscRow[] }).rows ?? [];
}

const key = (row: GscRow) => String(row.keys?.[0] ?? "");
const metrics = (row?: GscRow) => ({ clicks: row?.clicks ?? 0, impressions: row?.impressions ?? 0, ctr: row?.ctr ?? 0, position: row?.position ?? 0 });

export function contentPerformance(query: ContentPerformanceQuery) {
  return cached(`content-perf:${query.kind}:${query.slug}:${query.days}`, TTL_MS, () => load(query), query.fresh === "1");
}

async function load({ kind, slug, days }: ContentPerformanceQuery) {
  const path = livePath({ kind, slug });
  const span = Number(days);
  const end = shiftDate(todayIST(), -GSC_LAG_DAYS);
  const start = shiftDate(end, -(span - 1));
  const prevEnd = shiftDate(start, -1);
  const prevStart = shiftDate(prevEnd, -(span - 1));
  const page = { dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: `${ORIGIN}${path}` }] }] };
  const win = { startDate: start, endDate: end, ...page };

  const [search, views] = await Promise.all([
    searchConsoleConfigured()
      ? Promise.all([
          gsc(win),
          gsc({ startDate: prevStart, endDate: prevEnd, ...page }),
          gsc({ ...win, dimensions: ["date"], rowLimit: 100 }),
          gsc({ ...win, dimensions: ["query"], rowLimit: 100 }),
          gsc({ ...win, dimensions: ["country"], rowLimit: 10 }),
          gsc({ ...win, dimensions: ["device"] }),
        ]).then(([now, prev, daily, queries, countries, devices]) => ({
          current: metrics(now[0]),
          previous: metrics(prev[0]),
          daily: daily.map((r) => ({ key: key(r), ...metrics(r) })),
          queries: queries.map((r) => ({ query: key(r), ...metrics(r) })).sort((a, b) => b.impressions - a.impressions),
          countries: countries.map((r) => ({ value: key(r).toUpperCase(), ...metrics(r) })),
          devices: devices.map((r) => ({ value: key(r).toLowerCase(), ...metrics(r) })),
        }))
      : null,
    posthogConfigured() ? pageViews(path, start, end, prevStart) : null,
  ]);

  return { generatedAt: new Date().toISOString(), url: `${ORIGIN}${path}`, range: { start, end, prevStart, prevEnd }, search, views };
}

const n = (value: unknown) => Number(value ?? 0) || 0;

/** PostHog pageviews of one marketing path; `path` is built from a validated slug, so it is safe to inline. */
async function pageViews(path: string, start: string, end: string, prevStart: string) {
  const at = (date: string) => `toDateTime('${date} 00:00:00', 'Asia/Kolkata')`;
  const base = `event = '$pageview' AND coalesce(properties.$host, '') IN ('smolbusiness.in', 'www.smolbusiness.in') AND properties.$pathname = '${path}'`;
  const window = `${base} AND timestamp >= ${at(start)} AND timestamp < ${at(shiftDate(end, 1))}`;
  const [totals, daily, places, sources] = await Promise.all([
    hog(`SELECT if(timestamp >= ${at(start)}, 'current', 'previous') AS win, count() AS views, uniq(person_id) AS visitors
      FROM events WHERE ${base} AND timestamp >= ${at(prevStart)} AND timestamp < ${at(shiftDate(end, 1))} GROUP BY win`),
    hog(`SELECT formatDateTime(toTimeZone(timestamp, 'Asia/Kolkata'), '%Y-%m-%d') AS key, count() AS views FROM events WHERE ${window} GROUP BY key`),
    hog(`SELECT coalesce(properties.$geoip_country_name, 'Unknown') AS country, coalesce(properties.$geoip_city_name, 'Unknown') AS city, uniq(person_id) AS people
      FROM events WHERE ${window} GROUP BY country, city ORDER BY people DESC LIMIT 15`),
    hog(`SELECT multiIf(coalesce(properties.utm_source, '') != '', lower(properties.utm_source),
        coalesce(properties.$referring_domain, '$direct') IN ('$direct', ''), 'direct',
        replaceRegexpOne(properties.$referring_domain, '^(www|l|m|lm)\\\\.', '')) AS source, uniq(properties.$session_id) AS sessions
      FROM events WHERE ${window} GROUP BY source ORDER BY sessions DESC LIMIT 10`),
  ]);
  const total = (win: string) => {
    const row = totals.find((r) => r.win === win);
    return { views: n(row?.views), visitors: n(row?.visitors) };
  };
  return {
    current: total("current"),
    previous: total("previous"),
    daily: daily.map((r) => ({ key: String(r.key), views: n(r.views) })),
    places: places.map((r) => ({ country: String(r.country), city: String(r.city), people: n(r.people) })),
    sources: sources.map((r) => ({ source: String(r.source), sessions: n(r.sessions) })),
  };
}
export type ContentPerformance = Awaited<ReturnType<typeof load>>;
