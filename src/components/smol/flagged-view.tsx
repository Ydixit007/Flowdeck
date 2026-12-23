"use client";

import * as React from "react";
import Link from "next/link";
import { AtSign, Flag, Globe, IndianRupee, Mail, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { groupSmallSigns, type FlagState, type SmallSign } from "@/lib/smol-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { ContactLink, CopyValue, StoreLink, fmtDate, money, num, sellerHref, useSmolFetch, useUrlState } from "@/components/smol/smol-ui";

// Stores the scam check paused or flagged, reasons first; the decision itself is made on the seller page.

interface FlaggedStore {
  _id: string;
  state: FlagState;
  storeName?: string;
  domain?: string;
  email?: string;
  phone?: string;
  countryCode?: string;
  instagram?: string;
  paymentConfig?: { upi?: { vpa?: string } };
  createdAt?: string;
  reasons: string[];
  flaggedAt: number | null;
  orders: number;
  paidOrders: number;
  productCount: number;
  products: { name?: string; price?: number; image?: string }[];
}

const STATES: Record<FlagState, { label: string; badge: "danger" | "warning" }> = {
  paused: { label: "Orders paused", badge: "danger" },
  high: { label: "High risk", badge: "danger" },
  medium: { label: "Worth a look", badge: "warning" },
};
const TABS = ["", "paused", "high", "medium", "small"] as const;

export function FlaggedView() {
  const url = useUrlState();
  const { data, error } = useSmolFetch<FlaggedStore[]>("/api/smol/flagged");
  const tab = TABS.find((t) => t === url.get("state")) ?? "";
  const rows = (data ?? []).filter((row) => !tab || row.state === tab);
  // A live scan of every store, so it runs only when the tab is open.
  const signs = useSmolFetch<SmallSign[]>(tab === "small" ? "/api/smol/admin/small-signs" : null);
  const small = data && signs.data?.filter((sign) => !data.some((row) => row._id === sign.storeId));

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-4 p-3 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Flagged stores</h2>
        <p className="text-[12px] text-muted-foreground">Stores the scam check wants you to look at. These are signs, not proof.</p>
      </div>

      <nav className="fd-no-scrollbar flex gap-1 overflow-x-auto border-b border-border" aria-label="Flag">
        {TABS.map((key) => (
          <button
            key={key || "all"}
            type="button"
            onClick={() => url.set({ state: key })}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-2.5 py-2.5 text-[13px] font-medium transition-colors",
              tab === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {key === "small" ? "Small signs" : key ? STATES[key].label : "All"}
            {(key === "small" ? small : data) ? (
              <span className="ml-1.5 text-[11px] tabular-nums text-muted-foreground">{num((key === "small" ? small : data?.filter((row) => !key || row.state === key))?.length ?? 0)}</span>
            ) : null}
          </button>
        ))}
      </nav>

      {error ? <EmptyState icon={<Flag />} title="Could not load" description={error} /> : null}
      {!data && !error && tab !== "small" ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />) : null}
      {tab === "small" ? <SmallSigns rows={small} error={signs.error} /> : null}
      {data && !rows.length && tab !== "small" ? <EmptyState icon={<Flag />} title="Nothing to check" description="Stores show up here when the scam check pauses or flags them." /> : null}

      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row._id} className="fd-panel space-y-3 p-4 text-[13px]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={sellerHref(row._id)} className="text-[15px] font-semibold hover:text-primary hover:underline">
                    {row.storeName || row.domain || "Unnamed store"}
                  </Link>
                  <Badge variant={STATES[row.state].badge}>{STATES[row.state].label}</Badge>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-muted-foreground [&_svg]:size-3.5">
                  {row.domain ? (
                    <StoreLink domain={row.domain} className="inline-flex items-center gap-1">
                      <Globe /> {row.domain}
                    </StoreLink>
                  ) : null}
                  {row.phone ? (
                    <ContactLink kind="phone" value={row.phone} countryCode={row.countryCode} className="inline-flex items-center gap-1">
                      <Phone /> {row.phone}
                    </ContactLink>
                  ) : null}
                  {row.email ? (
                    <ContactLink kind="email" value={row.email} className="inline-flex items-center gap-1">
                      <Mail /> {row.email}
                    </ContactLink>
                  ) : null}
                  {row.paymentConfig?.upi?.vpa ? (
                    <CopyValue label="UPI ID" value={row.paymentConfig.upi.vpa} className="inline-flex items-center gap-1">
                      <IndianRupee /> {row.paymentConfig.upi.vpa}
                    </CopyValue>
                  ) : null}
                  {row.instagram ? (
                    <a href={`https://instagram.com/${row.instagram.replace(/^@/, "")}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-primary hover:underline">
                      <AtSign /> {row.instagram.replace(/^@/, "")}
                    </a>
                  ) : null}
                </div>
                <p className="text-[12px] text-muted-foreground">
                  Joined {fmtDate(row.createdAt, "d MMM yyyy")}
                  {row.flaggedAt ? ` · flagged ${fmtDate(new Date(row.flaggedAt).toISOString())}` : ""} · {num(row.orders)} orders, {num(row.paidOrders)} paid
                </p>
              </div>
              <Button asChild size="sm" variant="secondary">
                <Link href={sellerHref(row._id)}>Review</Link>
              </Button>
            </div>

            <ul className="list-disc space-y-1 pl-5">
              {row.reasons.length ? row.reasons.map((reason) => <li key={reason} className="break-words">{reason}</li>) : <li className="text-muted-foreground">No reason was saved.</li>}
            </ul>

            {row.products.length ? (
              <div className="fd-no-scrollbar flex gap-2 overflow-x-auto">
                {row.products.map((product, index) => (
                  <div key={index} className="w-24 shrink-0 text-[11px]">
                    {product.image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- remote seller image, arbitrary host
                      <img src={product.image} alt="" loading="lazy" className="size-24 rounded-md border border-border object-cover" />
                    ) : (
                      <div className="size-24 rounded-md bg-muted" />
                    )}
                    <p className="mt-1 truncate" title={product.name}>{product.name}</p>
                    <p className="font-medium tabular-nums">{money(product.price)}</p>
                  </div>
                ))}
                {row.productCount > row.products.length ? (
                  <Link href={`${sellerHref(row._id)}?tab=products`} className="flex size-24 shrink-0 items-center justify-center rounded-md border border-border text-[12px] text-muted-foreground hover:text-foreground">
                    +{num(row.productCount - row.products.length)} more
                  </Link>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The mail's "Small signs" table: linked stores share a row. */
function SmallSigns({ rows, error }: { rows?: SmallSign[] | null; error: string | null }) {
  if (error) return <EmptyState icon={<Flag />} title="Could not load" description={error} />;
  if (!rows) return <Skeleton className="h-44" />;
  if (!rows.length) return <EmptyState icon={<Flag />} title="No small signs" description="No other store has any signs right now." />;
  return (
    <section className="fd-panel overflow-hidden">
      <p className="border-b border-border px-3 py-2 text-[12px] text-muted-foreground">Nothing to do unless a name looks wrong to you. Stores in one row are linked.</p>
      <table className="w-full text-[13px]">
        <thead className="text-left text-[12px] text-muted-foreground">
          <tr className="border-b border-border bg-surface-sunken">
            <th className="w-1/2 px-3 py-2 font-medium">Store</th>
            <th className="px-3 py-2 font-medium">Why</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {groupSmallSigns(rows).map(({ stores, why }) => (
            <tr key={stores[0]?.storeId} className="align-top">
              <td className="space-y-1 break-words px-3 py-2.5">
                {stores.map((store) => (
                  <Link key={store.storeId} href={sellerHref(store.storeId)} className="block font-medium hover:text-primary hover:underline">
                    {store.storeName || "Unnamed store"}
                  </Link>
                ))}
              </td>
              <td className="space-y-1 break-words px-3 py-2.5">
                {why.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
