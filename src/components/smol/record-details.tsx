"use client";

import * as React from "react";
import { ExternalLink, ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { isAbandonedOrder, storeUrl } from "@/lib/smol-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ContactLink, CopyValue, badgeVariant, fmtDate, money, num, useSmol, useSmolFetch, type Row } from "@/components/smol/smol-ui";

// Shared popup blocks (headline facts, then pairs of equal cards) and the product and order layouts.

export type ViewProps = { doc: Row; related: Record<string, unknown> | null };

/** Sellers type these links, so only http(s) ever becomes one. */
export const httpUrl = (value: unknown) => (typeof value === "string" && /^https?:\/\//i.test(value) ? value : null);
export const words = (value: unknown) => String(value ?? "").replace(/_/g, " ");
const METHOD: Record<string, string> = { upi_manual: "UPI", razorpay: "Razorpay", cod: "Cash on delivery" };

export function Section({ title, children, className }: { title: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col overflow-hidden rounded-lg border border-border", className)}>
      <h3 className="border-b border-border bg-surface-sunken px-4 py-2.5 text-[13px] font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Two equal columns; cards in a row share a height and an odd last card fills the row. */
export const Cards = ({ children }: { children: React.ReactNode }) => (
  <div className="grid gap-4 md:grid-cols-2 md:[&>*:last-child:nth-child(odd)]:col-span-2">{children}</div>
);

const FACT_COLUMNS = ["grid-cols-1", "grid-cols-1", "grid-cols-2", "grid-cols-1 sm:grid-cols-3", "grid-cols-2 md:grid-cols-4"];

/** The headline numbers, up to four across, the row always full. */
export const Facts = ({ children }: { children: React.ReactNode }) => (
  <div className={cn("grid gap-px overflow-hidden rounded-lg border border-border bg-border", FACT_COLUMNS[React.Children.toArray(children).length])}>{children}</div>
);

export function Fact({ label, children, note }: { label: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <div className="mt-1 break-words text-[18px] font-semibold leading-7 tabular-nums">{children}</div>
      {note ? <div className="mt-0.5 text-[12px] text-muted-foreground">{note}</div> : null}
    </div>
  );
}

export type LineRows = [string, React.ReactNode][];
export const filled = (rows: LineRows) => rows.filter(([, value]) => value !== null && value !== undefined && value !== "" && value !== false);

/** Label and value rows, empty values left out; `amounts` lines the values up on the right. */
export function Lines({ rows, amounts }: { rows: LineRows; amounts?: boolean }) {
  const shown = filled(rows);
  if (!shown.length) return <p className="px-4 py-3 text-muted-foreground">Nothing here.</p>;
  return (
    <dl className={cn("px-4 py-2", amounts && "mt-auto border-t border-border")}>
      {shown.map(([label, value]) => (
        <div key={label} className={cn("grid items-baseline gap-3 py-1.5", amounts ? "grid-cols-[1fr_auto]" : "grid-cols-[7.5rem_minmax(0,1fr)]")}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const YesNo = ({ on }: { on: boolean }) => <Badge variant={on ? "success" : "outline"}>{on ? "Yes" : "No"}</Badge>;

export function OpenLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
      {children} <ExternalLink className="size-3 shrink-0" />
    </a>
  );
}

export function Photo({ src, alt, className }: { src: unknown; alt: string; className?: string }) {
  const [broken, setBroken] = React.useState(false);
  const url = httpUrl(src);
  if (!url || broken) {
    return (
      <span className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)} role="img" aria-label="No photo">
        <ImageOff className="size-4" />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- remote seller image, arbitrary host
  return <img src={url} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={className} />;
}

interface Variant {
  _id?: string;
  attributes?: Record<string, string>;
  price?: number;
  mrp?: number;
  stock?: number;
  sku?: string;
}

interface Timer {
  enabled?: boolean;
  message?: string;
  mode?: string;
  endsAt?: string;
  dailyStart?: string;
  dailyEnd?: string;
}

export const list = <T,>(value: unknown) => (Array.isArray(value) ? value : []) as T[];
const attributeText = (attributes?: Record<string, string>) => Object.entries(attributes ?? {}).map(([key, value]) => `${key}: ${value}`).join(" · ");

export function ProductDetails({ doc }: { doc: Row }) {
  const { meta } = useSmol();
  const name = String(doc.name ?? "");
  const photos = [...new Set([doc.primaryImage, ...list<string>(doc.images)].filter(Boolean))] as string[];
  const [picked, setPicked] = React.useState(0);
  const cover = photos[picked];
  const videos = list<string>(doc.videos);
  const variants = list<Variant>(doc.variants);
  const price = Number(doc.price ?? 0);
  const mrp = Number(doc.mrp ?? 0);
  const off = mrp > price && mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0;
  const stock = variants.length ? variants.reduce((sum, variant) => sum + Number(variant.stock ?? 0), 0) : Number(doc.stock ?? 0);
  const domain = meta?.stores.find((store) => store.id === doc.storeId)?.domain;
  const timer = doc.offerTimer as Timer | undefined;
  const coverUrl = httpUrl(cover);
  const pageUrl = domain && doc.slug && doc.published ? `${storeUrl(domain)}/product/${encodeURIComponent(String(doc.slug))}` : null;

  return (
    <div className="space-y-4 text-[14px]">
      <Facts>
        <Fact label="Price" note={off ? <><s>{money(mrp)}</s> · {off}% off</> : null}>
          {money(price)}
          {doc.priceUnit ? <span className="text-[13px] font-normal text-muted-foreground"> / {String(doc.priceUnit)}</span> : null}
        </Fact>
        <Fact label="Stock" note={variants.length ? `across ${variants.length} variants` : null}>
          <span className={stock > 0 ? undefined : "text-destructive"}>{stock > 0 ? `${num(stock)} left` : "Out of stock"}</span>
        </Fact>
        <Fact label="Sold">{num(doc.purchaseCount)}</Fact>
        <Fact label="On the store" note={pageUrl ? <OpenLink href={pageUrl}>Open product page</OpenLink> : null}>{doc.published === true ? "Published" : "Hidden"}</Fact>
      </Facts>
      <Cards>
        <Section title={`Photos (${photos.length})`}>
          <div className="flex flex-1 flex-col gap-3 p-4">
            {coverUrl ? (
              <a href={coverUrl} target="_blank" rel="noreferrer" title="Open full size" className="flex flex-1 items-center rounded-md bg-surface-sunken">
                <Photo key={coverUrl} src={coverUrl} alt={name} className="aspect-[4/3] w-full rounded-md object-contain" />
              </a>
            ) : (
              <Photo src={null} alt="" className="aspect-[4/3] w-full flex-1 rounded-md" />
            )}
            {photos.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {photos.map((photo, index) => (
                  <button
                    key={photo}
                    type="button"
                    aria-label={`Photo ${index + 1}`}
                    aria-pressed={index === picked}
                    onClick={() => setPicked(index)}
                    className={cn("overflow-hidden rounded-md border-2", index === picked ? "border-primary" : "border-transparent hover:border-border")}
                  >
                    <Photo src={photo} alt="" className="size-14 object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </Section>
        <Section title="Details">
          <Lines
            rows={[
              ["Category", [doc.category, doc.subcategory].filter(Boolean).join(" › ")],
              ["Description", doc.description ? null : "None"],
              ["Keywords", list<string>(doc.seoKeywords).join(", ")],
              ["Weight", doc.weightGrams ? `${num(doc.weightGrams)} g` : null],
              ["Low stock alert", doc.lowStockAlert ? `At ${num(doc.lowStockAlert)} left` : null],
              ["Featured", <YesNo key="f" on={doc.isFeatured === true} />],
              ["Pre-orders", <YesNo key="o" on={doc.allowPreorder === true} />],
              ["Prepaid only", <YesNo key="n" on={doc.prepaidOnly === true} />],
              ["Refundable", <YesNo key="r" on={doc.finalSale !== true} />],
              ["Offer countdown", timer?.enabled ? [timer.message, timer.mode === "daily" ? `daily ${timer.dailyStart ?? ""} to ${timer.dailyEnd ?? ""}` : `ends ${fmtDate(timer.endsAt)}`].filter(Boolean).join(", ") : null],
              ["Added", fmtDate(doc.createdAt)],
              ["Last changed", fmtDate(doc.updatedAt)],
            ]}
          />
        </Section>
        {doc.description ? (
          <Section title="Description">
            <p className="whitespace-pre-wrap break-words px-4 py-3 leading-relaxed">{String(doc.description)}</p>
          </Section>
        ) : null}
        {variants.length ? (
          <Section title={`Variants (${variants.length})`}>
            <ul className="divide-y divide-border">
              {variants.map((variant, index) => (
                <li key={variant._id ?? index} className="flex items-center gap-4 px-4 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium">{attributeText(variant.attributes) || `Variant ${index + 1}`}</span>
                    {variant.sku ? <span className="block text-[12px] text-muted-foreground">SKU {variant.sku}</span> : null}
                  </span>
                  <span className={cn("tabular-nums", Number(variant.stock ?? 0) > 0 ? "text-muted-foreground" : "text-destructive")}>{num(variant.stock)} left</span>
                  <span className="w-20 text-right font-medium tabular-nums">{money(variant.price)}</span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {videos.length ? (
          <Section title={`Videos (${videos.length})`}>
            <div className="space-y-2 p-4">
              {videos.map((video, index) => {
                const url = httpUrl(video);
                if (!url) return null;
                return url.includes("/api/upload/video/") ? (
                  <video key={video} src={url} controls preload="metadata" className="max-h-72 w-full rounded-md bg-black" />
                ) : (
                  <p key={video}>
                    <OpenLink href={url}>Open video {index + 1}</OpenLink>
                  </p>
                );
              })}
            </div>
          </Section>
        ) : null}
      </Cards>
    </div>
  );
}

interface Item {
  productId?: string;
  name?: string;
  price?: number;
  quantity?: number;
  image?: string;
  attributes?: Record<string, string>;
  preorder?: boolean;
}

interface OrderEvent {
  at: string;
  kind: string;
  value?: string;
}

export interface Address {
  fullName?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  phone?: string;
}

const FLOW = ["pending", "confirmed", "processing", "shipped", "delivered"];
const EVENT_WORDS: Record<string, string> = {
  paid: "Payment received",
  proof: "Payment screenshot received",
  "proof-rejected": "Payment screenshot rejected",
  unbooked: "Delivery booking cancelled",
  "review-asked": "Asked for a review",
  "cart-unlocked": "Customer details unlocked",
  "cart-reminded": "Sent a WhatsApp reminder to finish checkout",
};
const eventText = ({ kind, value }: OrderEvent) =>
  kind === "status" ? `Moved to ${words(value)}` : kind === "booked" ? `Booked with ${words(value)}` : (EVENT_WORDS[kind] ?? words(kind));

const addressLines = (address: Address) => [address.fullName, address.addressLine1, address.addressLine2, [address.city, address.state, address.postalCode].filter(Boolean).join(", "), address.country].filter(Boolean);

interface SellerUpi {
  vpa?: string;
  payeeName?: string;
}

interface Proof {
  screenshotUrl?: string;
  utr?: string;
  reviewStatus?: string;
  submittedAt?: string;
}

/** The buyer's payment screenshot beside the seller's UPI ID, so the two can be compared. */
function PaymentCard({ doc, sellerUpi, rows }: { doc: Row; sellerUpi?: SellerUpi; rows: LineRows }) {
  const proof = doc.paymentProof as Proof | undefined;
  const stored = proof?.screenshotUrl;
  const external = !!stored && /^https?:/i.test(stored);
  const { data, error, reload } = useSmolFetch<{ url: string }>(stored && !external ? `/api/smol/admin/orders/${doc._id}/proof` : null);
  const [broken, setBroken] = React.useState(false);

  // A buyer can submit any outside link, so only our own storage loads by itself.
  const url = external ? stored : data?.url;
  const showImage = !!url && !broken && (!external || url.startsWith("https://firebasestorage.googleapis.com/"));
  return (
    <Section title="Payment">
      <div className="flex flex-1 flex-col sm:flex-row">
        {stored ? (
          <div className="flex shrink-0 items-center justify-center border-b border-border bg-surface-sunken p-3 text-center text-[13px] text-muted-foreground sm:w-44 sm:border-b-0 sm:border-r">
            {showImage ? (
              <a href={url} target="_blank" rel="noreferrer" title="Open full size">
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link, can't be optimised */}
                <img src={url} alt="Payment screenshot" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="max-h-60 max-w-full rounded-md border border-border" />
              </a>
            ) : error ? (
              <div className="space-y-2">
                <p>Could not load the screenshot.</p>
                <Button size="sm" variant="secondary" onClick={reload}>Try again</Button>
              </div>
            ) : url ? (
              <OpenLink href={url}>Open screenshot</OpenLink>
            ) : (
              <p>Loading screenshot…</p>
            )}
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <Lines
            rows={[
              ["Seller UPI ID", sellerUpi?.vpa ? <CopyValue key="upi" label="UPI ID" value={sellerUpi.vpa} className="break-all text-left" /> : null],
              ["Seller name", sellerUpi?.vpa ? sellerUpi.payeeName : null],
              ["Proof", proof ? <Badge key="proof" variant={badgeVariant(String(proof.reviewStatus))}>{words(proof.reviewStatus)}</Badge> : null],
              ["Proof sent", proof?.submittedAt ? fmtDate(proof.submittedAt) : null],
              ["UTR", proof ? proof.utr ? <CopyValue key="utr" label="UTR" value={proof.utr} className="break-all text-left" /> : "Not given, screenshot only" : null],
              ...rows,
            ]}
          />
        </div>
      </div>
    </Section>
  );
}

export const AddressCard = ({ title, address, buyerPhone }: { title: string; address: Address; buyerPhone?: string }) => (
  <Section title={title}>
    <address className="space-y-1 break-words px-4 py-3 not-italic">
      {addressLines(address).map((line, index) => (
        <p key={index} className={index === 0 ? "font-medium" : undefined}>{line}</p>
      ))}
      {address.phone && address.phone !== buyerPhone ? <ContactLink kind="phone" value={address.phone} /> : null}
    </address>
  </Section>
);

function OrderDetails({ doc, sellerUpi }: { doc: Row; sellerUpi?: SellerUpi }) {
  const { openRecord } = useSmol();
  const items = list<Item>(doc.items);
  const customer = (doc.customerInfo ?? {}) as { firstName?: string; lastName?: string; email?: string; phone?: string };
  const payment = (doc.paymentInfo ?? {}) as { method?: string; gatewayOrderId?: string; gatewayPaymentId?: string };
  const address = (doc.shippingAddress ?? null) as Address | null;
  const billing = (doc.billingAddress ?? null) as Address | null;
  const ship = (doc.shippingInfo ?? {}) as Record<string, unknown> & { ndr?: { reason?: string; attempts?: number } };
  const coupon = (doc.couponInfo as { code?: string } | undefined)?.code;
  const status = String(doc.status ?? "pending");
  const abandoned = isAbandonedOrder(doc);
  const at = FLOW.indexOf(status);
  const events = [...(doc.createdAt ? [{ at: String(doc.createdAt), text: "Order placed" }] : []), ...list<OrderEvent>(doc.history).map((event) => ({ at: event.at, text: eventText(event) }))].reverse();
  const tracking = httpUrl(ship.trackingUrl);
  // Orders paid before 9 Dec 2026 have no paidAt.
  const paidAt = doc.paidAt ?? list<OrderEvent>(doc.history).find((event) => event.kind === "paid")?.at;
  const pieces = items.reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);
  const shipping: LineRows = [
    ["Courier", String(ship.courierName ?? ship.provider ?? "")],
    ["AWB", ship.awbCode ? <CopyValue key="awb" label="AWB" value={String(ship.awbCode)} /> : null],
    ["Parcel status", words(ship.trackingStatus)],
    ["Expected", ship.estimatedDelivery ? fmtDate(ship.estimatedDelivery, "d MMM yyyy") : null],
    ["Courier charge", ship.providerCost ? money(ship.providerCost) : null],
    ["Failed delivery", ship.ndr ? [ship.ndr.reason, ship.ndr.attempts ? `${ship.ndr.attempts} tries` : null].filter(Boolean).join(", ") || "Yes" : null],
    ["Tracking", tracking ? <OpenLink key="track" href={tracking}>Track parcel</OpenLink> : null],
  ];
  const charge = (label: string, value: unknown, sign = ""): [string, React.ReactNode] => [label, Number(value ?? 0) ? `${sign}${money(value)}` : null];

  return (
    <div className="space-y-4 text-[14px]">
      <Facts>
        <Fact label="Total">{money(doc.totalAmount)}</Fact>
        <Fact label="Payment">
          <span className="flex flex-wrap items-center gap-2">
            {METHOD[payment.method ?? ""] ?? (words(payment.method) || "Not chosen")}
            <Badge variant={badgeVariant(String(doc.paymentStatus))}>{words(doc.paymentStatus)}</Badge>
          </span>
        </Fact>
        <Fact label="Items">{num(pieces)}</Fact>
        <Fact label="Placed">{fmtDate(doc.createdAt)}</Fact>
      </Facts>

      {abandoned ? (
        <p className="rounded-lg border border-border px-4 py-3 text-muted-foreground">The buyer did not finish paying, so the stock went back.</p>
      ) : at < 0 ? (
        <p className="rounded-lg border border-border px-4 py-3 text-muted-foreground">
          This order was {status}.{doc.cancellationReason ? ` Reason: ${String(doc.cancellationReason)}` : ""}
        </p>
      ) : (
        <ol className="flex gap-1.5" aria-label="Progress">
          {FLOW.map((step, index) => (
            <li key={step} className="min-w-0 flex-1" aria-current={index === at ? "step" : undefined}>
              <span className={cn("block h-1.5 rounded-full", index <= at ? "bg-primary" : "bg-muted")} />
              <span className={cn("mt-1.5 block truncate text-[12px] capitalize", index <= at ? "font-medium" : "text-muted-foreground")}>{step}</span>
            </li>
          ))}
        </ol>
      )}
      {doc.refundNeeded === true ? <p className="rounded-lg border border-destructive/40 px-4 py-3 text-destructive">The buyer paid but the order was cancelled. A refund is needed.</p> : null}

      <Cards>
        <Section title="Items">
          <ul className="divide-y divide-border">
            {items.map((item, index) => (
              <li key={index}>
                <button
                  type="button"
                  disabled={!item.productId}
                  title="Open product"
                  onClick={() => openRecord("products", String(item.productId))}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left enabled:hover:bg-muted/50"
                >
                  <Photo src={item.image} alt="" className="size-14 shrink-0 rounded-md border border-border object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium">{item.name}</span>
                    <span className="block text-[13px] text-muted-foreground">
                      {[`${money(item.price)} × ${num(item.quantity)}`, attributeText(item.attributes), item.preorder ? "Pre-order" : ""].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="font-medium tabular-nums">{money(Number(item.price ?? 0) * Number(item.quantity ?? 0))}</span>
                </button>
              </li>
            ))}
          </ul>
          <Lines
            amounts
            rows={[
              ["Subtotal", money(doc.subtotal)],
              charge("Delivery", doc.shippingFee),
              charge("COD fee", doc.codCharge),
              charge("Gift wrap", doc.giftWrapCharge),
              charge("Tax", doc.tax),
              charge(coupon ? `Discount (${coupon})` : "Discount", doc.discount, "−"),
              ["Total", <span key="total" className="text-[16px] font-semibold">{money(doc.totalAmount)}</span>],
            ]}
          />
        </Section>
        <PaymentCard
          doc={doc}
          sellerUpi={sellerUpi}
          rows={[
            ["Paid on", paidAt ? fmtDate(paidAt) : ["paid", "refunded"].includes(String(doc.paymentStatus)) ? "Date not saved" : "Not paid yet"],
            ["Payment ID", payment.gatewayPaymentId ? <CopyValue key="pay" label="Payment ID" value={payment.gatewayPaymentId} className="break-all text-left" /> : null],
            ["Gateway order", payment.gatewayOrderId ? <CopyValue key="order" label="Gateway order" value={payment.gatewayOrderId} className="break-all text-left" /> : null],
          ]}
        />
        <Section title="Customer">
          <Lines
            rows={[
              ["Name", [customer.firstName, customer.lastName].filter(Boolean).join(" ")],
              ["Phone", customer.phone ? <ContactLink key="phone" kind="phone" value={customer.phone} /> : null],
              ["Email", customer.email ? <ContactLink key="email" kind="email" value={customer.email} className="break-all" /> : null],
              ["Phone checked", doc.phoneVerified === false ? "No OTP" : null],
              ["Seller's tags", list<string>(doc.tags).join(", ")],
            ]}
          />
        </Section>
        {address ? <AddressCard title="Delivery address" address={address} buyerPhone={customer.phone} /> : null}
        {billing && addressLines(billing).join() !== addressLines(address ?? {}).join() ? <AddressCard title="Billing address" address={billing} buyerPhone={customer.phone} /> : null}
        {filled(shipping).length ? (
          <Section title="Shipping">
            <Lines rows={shipping} />
          </Section>
        ) : null}
        {doc.notes ? (
          <Section title="Note from the buyer">
            <p className="whitespace-pre-wrap break-words px-4 py-3">{String(doc.notes)}</p>
          </Section>
        ) : null}
        <Section title="History">
          <ol className="divide-y divide-border">
            {events.map((event, index) => (
              <li key={index} className="flex justify-between gap-4 px-4 py-2.5">
                <span className="min-w-0 break-words">{event.text}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">{fmtDate(event.at)}</span>
              </li>
            ))}
          </ol>
        </Section>
      </Cards>
    </div>
  );
}

export const OrderView = ({ doc, related }: ViewProps) => <OrderDetails doc={doc} sellerUpi={related?.upi as SellerUpi | undefined} />;
