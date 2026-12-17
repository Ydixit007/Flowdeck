"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { formatDistanceToNow } from "date-fns";
import { ArrowLeft, BarChart3, Eye, Hash, MousePointerClick, RefreshCw, Search, Users } from "lucide-react";
import { qs } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { livePath, type ContentDoc } from "@/lib/content";
import type { ContentPerformance as Perf } from "@/server/smol-search";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { BarList, Delta, Kpi, Panel, fmtDate, num, useSmolFetch, useUrlState } from "@/components/smol/smol-ui";

const TrendChart = dynamic(() => import("@/components/smol/trend-chart"), { ssr: false, loading: () => <Skeleton className="h-full" /> });

type Result = ({ configured: true } & Perf) | { configured: false };

const METRICS = [
  { key: "clicks", label: "Google clicks" },
  { key: "impressions", label: "Impressions" },
  { key: "position", label: "Avg position" },
  { key: "views", label: "Page views" },
] as const;

const ctr = (value: number) => `${(value * 100).toFixed(2)}%`;
const position = (value: number) => (value ? value.toFixed(1) : "—");
const EDIT_LABEL = { meta: "title/description", body: "content", rewrite: "rewrite or revert" } as const;

/** One published page's search and traffic numbers: Search Console for ranking and search terms, PostHog for views and places. */
export function ContentPerformanceView({ id }: { id: string }) {
  const url = useUrlState();
  const days = url.get("days") === "90" ? "90" : "28";
  const [metric, setMetric] = React.useState<(typeof METRICS)[number]["key"]>("clicks");
  const { data: doc, error: docError } = useSmolFetch<ContentDoc>(`/api/smol/content/${id}`);
  const { data: result, error, loading, reload } = useSmolFetch<Result>(
    doc?.published ? `/api/smol/content-performance${qs({ kind: doc.kind, slug: doc.slug, days })}` : null,
  );

  if (docError) return <EmptyState title="Could not load this page" description={docError} />;
  if (!doc) return <Skeleton className="m-5 h-[70vh]" />;
  if (!doc.published) return <EmptyState icon={<BarChart3 />} title="Not live yet" description="Numbers appear here once the page is published and Google has seen it." />;
  if (result && !result.configured) {
    return <EmptyState icon={<BarChart3 />} title="Analytics not connected" description="Set GSC_CLIENT_ID, GSC_CLIENT_SECRET and GSC_REFRESH_TOKEN (Search Console) and the POSTHOG_* keys, then redeploy." />;
  }
  const data = result?.configured ? result : null;
  const s = data?.search;
  const v = data?.views;
  const daily = new Map<string, { key: string; clicks: number; impressions: number; position: number; views: number }>();
  for (const row of s?.daily ?? []) daily.set(row.key, { key: row.key, clicks: row.clicks, impressions: row.impressions, position: row.position, views: 0 });
  for (const row of v?.daily ?? []) daily.set(row.key, { ...(daily.get(row.key) ?? { key: row.key, clicks: 0, impressions: 0, position: 0 }), views: row.views });
  const series = [...daily.values()].sort((a, b) => a.key.localeCompare(b.key));
  const locked = doc.lockUntil && new Date(doc.lockUntil) > new Date();

  return (
    <div className="mx-auto w-full max-w-[1300px] space-y-5 p-3 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/smol/content/${id}`} className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Back to editor
          </Link>
          <h2 className="mt-1 truncate text-lg font-semibold tracking-tight">{doc.title}</h2>
          <p className="text-[12px] text-muted-foreground">
            <a href={data?.url} target="_blank" rel="noreferrer" className="hover:underline">{livePath(doc)}</a>
            {data ? ` · ${fmtDate(`${data.range.start}T00:00:00`, "d MMM")} – ${fmtDate(`${data.range.end}T00:00:00`, "d MMM yy")} vs the ${days} days before` : ""}
            {data ? ` · updated ${formatDistanceToNow(new Date(data.generatedAt), { addSuffix: true })}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Period" className="flex items-center rounded-lg border border-border bg-surface-sunken p-0.5">
            {(["28", "90"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => url.set({ days: d === "28" ? null : d })}
                className={cn("h-7 rounded-md px-2.5 text-[12px] font-medium", days === d ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {d} days
              </button>
            ))}
          </div>
          <Button variant="outline" size="icon-sm" onClick={reload} aria-label="Refresh">
            <RefreshCw className={cn(loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      <p className="fd-panel px-4 py-2.5 text-[12px] text-muted-foreground">
        Published {fmtDate(`${doc.date}T00:00:00`, "d MMM yy")}
        {doc.updated ? ` · updated ${fmtDate(`${doc.updated}T00:00:00`, "d MMM yy")}` : ""}
        {doc.lastEditClass ? ` · last edit: ${EDIT_LABEL[doc.lastEditClass]}` : ""}
        {locked ? ` · SEO optimiser won't touch it until ${fmtDate(doc.lockUntil, "d MMM yy")}` : " · open to the SEO optimiser"}
        {doc.proposal ? (
          <span className="mt-1 block text-foreground">
            Optimiser suggestion waiting in the editor ({EDIT_LABEL[doc.proposal.editClass]}): {doc.proposal.reason}
          </span>
        ) : null}
      </p>

      {error && !data ? <EmptyState icon={<BarChart3 />} title="Could not load the numbers" description={error} /> : null}

      {!data ? (
        !error ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[92px]" />)}
          </div>
        ) : null
      ) : (
        <div className={cn("space-y-5 transition-opacity", loading && "opacity-60")}>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi icon={<MousePointerClick />} label="Google clicks" value={s ? num(s.current.clicks) : "—"} delta={s ? <Delta current={s.current.clicks} previous={s.previous.clicks} /> : null} hint={s ? `${ctr(s.current.ctr)} of searchers clicked` : "Search Console not connected"} />
            <Kpi icon={<Search />} label="Shown in Google" value={s ? num(s.current.impressions) : "—"} delta={s ? <Delta current={s.current.impressions} previous={s.previous.impressions} /> : null} hint="Times the page appeared in results" />
            <Kpi icon={<Hash />} label="Avg ranking" value={s ? position(s.current.position) : "—"} delta={s && s.previous.position ? <Delta current={Number(s.current.position.toFixed(1))} previous={Number(s.previous.position.toFixed(1))} invert /> : null} hint="Lower is better · 1–10 is page one" />
            <Kpi icon={<Eye />} label="Page views" value={v ? num(v.current.views) : "—"} delta={v ? <Delta current={v.current.views} previous={v.previous.views} /> : null} hint={v ? `${num(v.current.visitors)} people · all sources` : "PostHog not connected"} />
          </div>

          <Panel
            title="Over time"
            description="Daily · Search Console lags about 2 days"
            actions={
              <div role="group" aria-label="Metric" className="flex flex-wrap items-center rounded-lg border border-border bg-surface-sunken p-0.5">
                {METRICS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={metric === m.key}
                    onClick={() => setMetric(m.key)}
                    className={cn("h-6 rounded-md px-2 text-[11px] font-medium", metric === m.key ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            }
          >
            <div className="h-60 px-2 pb-2 pt-4">
              <TrendChart data={series} dataKey={metric} interval="day" label={METRICS.find((m) => m.key === metric)!.label} format={metric === "position" ? position : num} axisFormat={metric === "position" ? position : num} bars={metric !== "position"} />
            </div>
          </Panel>

          <Panel title="Search terms" description={s ? `What people typed when Google showed this page · ${s.queries.length} terms · Google hides rare ones` : "Search Console not connected"}>
            {s?.queries.length ? (
              <div className="fd-scroll-thin max-h-[420px] overflow-auto">
                <table className="w-full text-[12px]">
                  <thead className="sticky top-0 bg-surface text-left text-muted-foreground">
                    <tr className="border-b border-border">
                      <th className="px-4 py-2 font-medium">Search term</th>
                      <th className="px-3 py-2 text-right font-medium">Clicks</th>
                      <th className="px-3 py-2 text-right font-medium">Shown</th>
                      <th className="px-3 py-2 text-right font-medium">Click rate</th>
                      <th className="px-4 py-2 text-right font-medium">Ranking</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {s.queries.map((q) => (
                      <tr key={q.query} className="border-b border-border/60 last:border-0">
                        <td className="max-w-[420px] truncate px-4 py-1.5">{q.query}</td>
                        <td className="px-3 py-1.5 text-right">{num(q.clicks)}</td>
                        <td className="px-3 py-1.5 text-right">{num(q.impressions)}</td>
                        <td className="px-3 py-1.5 text-right">{ctr(q.ctr)}</td>
                        <td className={cn("px-4 py-1.5 text-right", q.position <= 10 ? "text-success" : q.position > 20 && "text-muted-foreground")}>{position(q.position)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-[12px] text-muted-foreground">No search terms in this period</p>
            )}
          </Panel>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Where Google searchers are" description="Impressions by country">
              <BarList rows={(s?.countries ?? []).map((c) => ({ key: c.value, label: c.value, value: c.impressions }))} />
            </Panel>
            <Panel title="Where readers are" description="People by city (PostHog)">
              <BarList rows={(v?.places ?? []).map((p) => ({ key: `${p.country}:${p.city}`, label: `${p.city}, ${p.country}`, value: p.people }))} />
            </Panel>
            <Panel title="How readers arrived" description="Sessions by source (PostHog)">
              <BarList rows={(v?.sources ?? []).map((r) => ({ key: r.source, label: r.source, value: r.sessions }))} />
            </Panel>
          </div>

          <Panel title="Devices in Google" description="Clicks and click rate by device">
            <BarList rows={(s?.devices ?? []).map((d) => ({ key: d.value, label: `${d.value} · ${ctr(d.ctr)} click rate · ranking ${position(d.position)}`, value: d.clicks }))} />
          </Panel>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Users className="size-3" /> Search Console counts Google only; page views count every visit PostHog saw.</p>
        </div>
      )}
    </div>
  );
}
