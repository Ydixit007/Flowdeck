"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { badgeVariant, ContactLink, fmtDate, num, Select, sellerHref, useSmolFetch, useUrlState } from "@/components/smol/smol-ui";

// Sellers who had paid orders, then went quiet (SMOL-434); the backend counts an order on the day it was paid.

interface QuietRow {
  storeId: string;
  storeName?: string;
  domain?: string;
  phone?: string;
  plan?: string;
  paidOrders: number;
  lastPaidAt: string;
  daysQuiet: number;
  lastLoginAt: string | null;
}

const DAY_MS = 86_400_000;
const WINDOWS = [7, 14, 30, 60, 90, 180];
const OPENED = { "": "Opened: any", week: "Opened in last 7 days", stale: "Not opened in 7 days", never: "Never opened" } as const;
type Opened = keyof typeof OPENED;

const COLUMNS: { key: keyof QuietRow; label: string; numeric?: boolean }[] = [
  { key: "storeName", label: "Seller" },
  { key: "phone", label: "Phone" },
  { key: "plan", label: "Plan" },
  { key: "paidOrders", label: "Paid orders", numeric: true },
  { key: "lastPaidAt", label: "Last paid order" },
  { key: "daysQuiet", label: "Days quiet", numeric: true },
  { key: "lastLoginAt", label: "Last opened" },
];

const openedMatch = (opened: Opened, at: string | null, now: number) => {
  if (!opened) return true;
  if (opened === "never") return !at;
  const recent = Boolean(at) && now - Date.parse(at as string) < 7 * DAY_MS;
  return opened === "week" ? recent : !recent;
};

/** Never-opened sorts as the oldest; ties keep the backend's biggest-first order. */
const sortValue = (row: QuietRow, key: keyof QuietRow) => {
  const value = row[key];
  if (key === "lastPaidAt" || key === "lastLoginAt") return value ? Date.parse(String(value)) : 0;
  return typeof value === "number" ? value : String(value ?? "").toLowerCase();
};

export function QuietSellersView() {
  const url = useUrlState();
  const activeDays = Number(url.get("activeDays")) || 30;
  const quietDays = Number(url.get("quietDays")) || 14;
  const plan = url.get("plan");
  const opened = (url.get("opened") in OPENED ? url.get("opened") : "") as Opened;
  const sort = (COLUMNS.some((c) => c.key === url.get("sort")) ? url.get("sort") : "paidOrders") as keyof QuietRow;
  const dir = url.get("dir") === "asc" ? 1 : -1;

  const { data, error, loading } = useSmolFetch<{ stores: QuietRow[] }>(`/api/smol/admin/quiet-sellers?activeDays=${activeDays}&quietDays=${quietDays}`);
  const all = data?.stores ?? [];
  const plans = [...new Set(all.map((r) => r.plan).filter(Boolean))] as string[];
  const [now] = React.useState(() => Date.now());
  const rows = all
    .filter((r) => (!plan || r.plan === plan) && openedMatch(opened, r.lastLoginAt, now))
    .sort((a, b) => {
      const x = sortValue(a, sort);
      const y = sortValue(b, sort);
      return x < y ? -dir : x > y ? dir : 0;
    });

  const toggleSort = (key: keyof QuietRow) => url.set({ sort: key, dir: sort === key && dir === -1 ? "asc" : null });

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-4 p-3 sm:p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          Quiet sellers
          {data ? <span className="rounded-md bg-muted px-1.5 py-0.5 text-[12px] font-medium tabular-nums text-muted-foreground">{num(rows.length)}</span> : null}
        </h2>
        <p className="text-[12px] text-muted-foreground">Sellers who got paid orders, then stopped. An order counts only once the money lands.</p>
      </div>

      <section className="fd-panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <Select value={quietDays} onChange={(e) => url.set({ quietDays: e.target.value })} aria-label="No paid order for">
            {WINDOWS.map((d) => (
              <option key={d} value={d}>
                No paid order for {d}+ days
              </option>
            ))}
          </Select>
          <Select value={activeDays} onChange={(e) => url.set({ activeDays: e.target.value })} aria-label="Sold within">
            {WINDOWS.map((d) => (
              <option key={d} value={d}>
                Sold in the {d} days before
              </option>
            ))}
          </Select>
          <Select value={plan} onChange={(e) => url.set({ plan: e.target.value })} aria-label="Plan">
            <option value="">Plan: all</option>
            {plans.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
          <Select value={opened} onChange={(e) => url.set({ opened: e.target.value })} aria-label="Last opened">
            {Object.entries(OPENED).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>

        {error ? <p className="border-b border-border px-3 py-2 text-[13px] text-destructive">{error}</p> : null}

        <div className="fd-scroll-thin overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="text-left text-[12px] text-muted-foreground">
              <tr className="border-b border-border bg-surface-sunken">
                {COLUMNS.map((column) => {
                  const active = sort === column.key;
                  const Icon = active ? (dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown;
                  return (
                    <th
                      key={column.key}
                      className={cn("px-3 py-2 font-medium first:sticky first:left-0 first:z-[1] first:bg-surface-sunken", column.numeric && "text-right")}
                      aria-sort={active ? (dir === 1 ? "ascending" : "descending") : undefined}
                    >
                      <button type="button" onClick={() => toggleSort(column.key)} className={cn("group inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground", active && "text-foreground")}>
                        {column.label}
                        <Icon className={cn("size-3", !active && "opacity-0 group-hover:opacity-60")} />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className={cn("divide-y divide-border transition-opacity", loading && data && "opacity-60")}>
              {!data && loading
                ? Array.from({ length: 6 }, (_, i) => (
                    <tr key={i}>
                      <td colSpan={COLUMNS.length} className="px-3 py-2">
                        <Skeleton className="h-5 w-full" />
                      </td>
                    </tr>
                  ))
                : rows.map((r) => (
                    <tr key={r.storeId} className="bg-surface hover:bg-muted">
                      <td className="sticky left-0 z-[1] bg-inherit px-3 py-2 font-medium">
                        <Link href={sellerHref(r.storeId)} className="whitespace-nowrap hover:text-primary hover:underline">
                          {r.storeName || r.domain || r.storeId}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{r.phone ? <ContactLink kind="phone" value={r.phone} /> : "—"}</td>
                      <td className="px-3 py-2">{r.plan ? <Badge variant={badgeVariant(r.plan)}>{r.plan}</Badge> : "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{num(r.paidOrders)}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{fmtDate(r.lastPaidAt, "d MMM yy")}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{num(r.daysQuiet)}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{r.lastLoginAt ? fmtDate(r.lastLoginAt) : <Badge variant="outline">never</Badge>}</td>
                    </tr>
                  ))}
              {data && !rows.length ? (
                <tr>
                  <td colSpan={COLUMNS.length} className="px-3 py-6 text-center text-muted-foreground">
                    No quiet sellers for these filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
