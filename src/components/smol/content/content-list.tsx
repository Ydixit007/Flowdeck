"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ExternalLink, FileText, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { KIND_LABEL, livePath, type ContentDoc, type ContentKind } from "@/lib/content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, Skeleton, Tabs, TabsList, TabsTrigger } from "@/components/ui/misc";
import { Select, useSmolFetch, useUrlState } from "@/components/smol/smol-ui";
import { StatusBadge } from "./content-panel";

// smolbusiness.in's blog posts and landing pages. The list is small (tens of pages), so search, sort and paging run client-side; every control lives in the URL.

type Status = "all" | "live" | "changes" | "draft";
type SortKey = "title" | "status" | "date" | "updated";
const SITE = "https://smolbusiness.in";
const statusOf = (d: ContentDoc): Exclude<Status, "all"> => (!d.published ? "draft" : d.hasUnpublishedChanges ? "changes" : "live");
const STATUS_RANK = { changes: 0, draft: 1, live: 2 };
const STATUSES: { key: Status; label: string }[] = [
  { key: "all", label: "All" },
  { key: "live", label: "Live" },
  { key: "changes", label: "Unpublished changes" },
  { key: "draft", label: "Drafts" },
];
const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "title", label: "Title" },
  { key: "status", label: "Status" },
  { key: "date", label: "Published", className: "hidden sm:table-cell" },
  { key: "updated", label: "Last edit", className: "hidden md:table-cell" },
];

const compare: Record<SortKey, (a: ContentDoc, b: ContentDoc) => number> = {
  title: (a, b) => a.title.localeCompare(b.title),
  status: (a, b) => STATUS_RANK[statusOf(a)] - STATUS_RANK[statusOf(b)],
  date: (a, b) => a.date.localeCompare(b.date),
  updated: (a, b) => (a.updatedAt ?? "").localeCompare(b.updatedAt ?? ""),
};

export function ContentList() {
  const router = useRouter();
  const { get, set } = useUrlState();
  const kind: ContentKind = get("kind") === "landing" ? "landing" : "blog";
  const status = (STATUSES.some((s) => s.key === get("status")) ? get("status") : "all") as Status;
  const sort = (COLUMNS.some((c) => c.key === get("sort")) ? get("sort") : "updated") as SortKey;
  const dir = get("dir") === "asc" ? "asc" : "desc";
  const limit = [20, 50, 100].includes(Number(get("limit"))) ? Number(get("limit")) : 20;
  const [query, setQuery] = React.useState(get("q"));
  const { data, error } = useSmolFetch<ContentDoc[]>(`/api/smol/content?kind=${kind}`);

  const q = query.trim().toLowerCase();
  const matching = (data ?? []).filter((d) => !q || d.title.toLowerCase().includes(q) || d.slug.includes(q));
  const counts = { all: matching.length, live: 0, changes: 0, draft: 0 };
  for (const d of matching) counts[statusOf(d)]++;
  const rows = matching
    .filter((d) => status === "all" || statusOf(d) === status)
    .sort((a, b) => (dir === "asc" ? 1 : -1) * compare[sort](a, b) || a.title.localeCompare(b.title));
  const pages = Math.max(1, Math.ceil(rows.length / limit));
  const page = Math.min(pages, Math.max(1, Number(get("page")) || 1));
  const shown = rows.slice((page - 1) * limit, page * limit);

  const toggleSort = (key: SortKey) =>
    set(sort === key ? { dir: dir === "asc" ? "desc" : "asc", page: null } : { sort: key, dir: key === "title" ? "asc" : "desc", page: null });
  const search = (value: string) => {
    setQuery(value);
    set({ q: value.trim() || null, page: null });
  };

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-4 p-3 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Website content</h2>
          <p className="text-[12px] text-muted-foreground">Blog posts and landing pages on smolbusiness.in. Publishing puts them live straight away, no deploy.</p>
        </div>
        <Button size="sm" asChild>
          <Link href={`/smol/content/new?kind=${kind}`}>
            <Plus /> New {kind === "blog" ? "post" : "landing page"}
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={kind} onValueChange={(v) => set({ kind: v === "blog" ? null : v, status: null, page: null })}>
          <TabsList>
            <TabsTrigger value="blog">{KIND_LABEL.blog}</TabsTrigger>
            <TabsTrigger value="landing">{KIND_LABEL.landing}</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative min-w-48 max-w-72 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => search(e.target.value)} placeholder="Search title or URL" className="h-8 pl-8 text-[13px]" aria-label="Search" />
        </div>
      </div>

      <section className="fd-panel overflow-hidden">
        <div className="fd-scroll-thin flex gap-1 overflow-x-auto border-b border-border px-2 py-1.5" role="tablist" aria-label="Status">
          {STATUSES.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={status === s.key}
              onClick={() => set({ status: s.key === "all" ? null : s.key, page: null })}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                status === s.key && "bg-muted text-foreground",
              )}
            >
              {s.label}
              <span className="rounded bg-background px-1 text-[11px] tabular-nums text-muted-foreground">{data ? counts[s.key] : "–"}</span>
            </button>
          ))}
        </div>

        {error ? (
          <EmptyState icon={<FileText />} title="Could not load content" description={error} />
        ) : !data ? (
          <div className="space-y-2 p-3">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<FileText />}
            title={q || status !== "all" ? "Nothing matches" : `No ${KIND_LABEL[kind].toLowerCase()} yet`}
            description={q || status !== "all" ? "Try another search or status." : "Create the first one."}
          />
        ) : (
          <div className="fd-scroll-thin overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="text-left text-[12px] text-muted-foreground">
                <tr className="border-b border-border bg-surface-sunken">
                  {COLUMNS.map((c) => {
                    const active = sort === c.key;
                    const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                    return (
                      <th key={c.key} className={cn("px-3 py-2 font-medium first:pl-4", c.className)} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}>
                        <button type="button" onClick={() => toggleSort(c.key)} className={cn("group inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground", active && "text-foreground")}>
                          {c.label}
                          <Icon className={cn("size-3", !active && "opacity-0 group-hover:opacity-60")} />
                        </button>
                      </th>
                    );
                  })}
                  <th className="w-10 px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((d) => (
                  <tr
                    key={d._id}
                    tabIndex={0}
                    className="group cursor-pointer bg-surface outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                    onClick={() => router.push(`/smol/content/${d._id}`)}
                    onKeyDown={(e) => e.key === "Enter" && router.push(`/smol/content/${d._id}`)}
                  >
                    <td className="max-w-[30rem] py-2.5 pr-3 pl-4">
                      <Link href={`/smol/content/${d._id}`} className="block truncate font-medium" onClick={(e) => e.stopPropagation()}>
                        {d.title}
                      </Link>
                      <span className="block truncate font-mono text-[11px] text-muted-foreground">{livePath(d)}</span>
                    </td>
                    <td className="px-3 py-2.5"><StatusBadge doc={d} /></td>
                    <td className="hidden px-3 py-2.5 tabular-nums text-muted-foreground sm:table-cell">
                      {d.date}
                      {d.updated && d.updated !== d.date ? <span className="block text-[11px]">updated {d.updated}</span> : null}
                    </td>
                    <td className="hidden px-3 py-2.5 text-muted-foreground md:table-cell">
                      {d.updatedAt ? formatDistanceToNow(new Date(d.updatedAt), { addSuffix: true }) : "—"}
                      {d.updatedBy ? <span className="block max-w-48 truncate text-[11px]">{d.updatedBy}</span> : null}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {d.published ? (
                        <a
                          href={`${SITE}${livePath(d)}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Open live page"
                          aria-label="Open live page"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-background hover:text-foreground focus-visible:opacity-100"
                        >
                          <ExternalLink className="size-3.5" />
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && rows.length > 0 ? (
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-[12px] text-muted-foreground">
            <span className="tabular-nums">{`${(page - 1) * limit + 1}–${Math.min(page * limit, rows.length)} of ${rows.length}`}</span>
            <div className="flex items-center gap-2">
              <Select value={limit} onChange={(e) => set({ limit: e.target.value === "20" ? null : e.target.value, page: null })} aria-label="Rows per page">
                {[20, 50, 100].map((size) => <option key={size} value={size}>{size} / page</option>)}
              </Select>
              <Button variant="ghost" size="icon-sm" disabled={page <= 1} onClick={() => set({ page: page - 1 === 1 ? null : page - 1 })} aria-label="Previous page"><ChevronLeft /></Button>
              <span className="tabular-nums">{page} / {pages}</span>
              <Button variant="ghost" size="icon-sm" disabled={page >= pages} onClick={() => set({ page: page + 1 })} aria-label="Next page"><ChevronRight /></Button>
            </div>
          </footer>
        ) : null}
      </section>
    </div>
  );
}
