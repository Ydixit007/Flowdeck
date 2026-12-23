"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Download } from "lucide-react";
import { KYC_DOCUMENTS, type SmolCollectionName } from "@/lib/smol-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { ContactLink, CopyValue, badgeVariant, fmtDate, money, num, useSmol, type Row } from "@/components/smol/smol-ui";
import { AddressCard, Cards, Fact, Facts, Lines, OpenLink, OrderView, Photo, ProductDetails, Section, YesNo, filled, httpUrl, list, words, type Address, type LineRows, type ViewProps } from "@/components/smol/record-details";

// Popup layouts for everything but products and orders, and the map that picks one.

/** "order.paid" or "subscriptionCancelled" → "Order paid", "Subscription cancelled". */
const title = (value: unknown) => {
  const text = String(value ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[._-]+/g, " ").trim().toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const day = (value: unknown) => fmtDate(value, "d MMM yyyy");
const isPast = (date: unknown) => new Date(String(date)).getTime() < Date.now();
const optionalDay = (value: unknown) => (value ? day(value) : null);
const status = (text: string, tone = text) => <Badge variant={badgeVariant(tone)}>{text}</Badge>;
const copyable = (label: string, value: unknown) => (value ? <CopyValue label={label} value={String(value)} className="break-all text-left" /> : null);
const phoneLink = (value: unknown) => (value ? <ContactLink kind="phone" value={String(value)} /> : null);
const emailLink = (value: unknown) => (value ? <ContactLink kind="email" value={String(value)} className="break-all" /> : null);

const Page = ({ children }: { children: React.ReactNode }) => <div className="space-y-4 text-[14px]">{children}</div>;

const Text = ({ children }: { children: unknown }) => <p className="whitespace-pre-wrap break-words px-4 py-3 leading-relaxed">{String(children)}</p>;

const RowsCard = ({ title: heading, rows }: { title: string; rows: LineRows }) =>
  filled(rows).length ? (
    <Section title={heading}>
      <Lines rows={rows} />
    </Section>
  ) : null;

function OrderButton({ id, children }: { id: unknown; children?: React.ReactNode }) {
  const { openRecord } = useSmol();
  return id ? (
    <button type="button" className="text-left text-primary hover:underline" onClick={() => openRecord("orders", String(id))}>
      {children ?? "Open order"}
    </button>
  ) : null;
}

function CustomerDetails({ doc, related }: ViewProps) {
  const { openRecord } = useSmol();
  const router = useRouter();
  const orders = list<Row>(related?.orders);
  const addresses = list<Address>(doc.addresses);
  const phone = String(doc.phone ?? "");
  const href = `/smol/orders?storeId=${String(doc.storeId ?? "")}&phone=${encodeURIComponent(phone)}`;
  return (
    <Page>
      <Facts>
        <Fact label="Orders">{num(doc.totalOrders)}</Fact>
        <Fact label="Spent">{money(doc.totalSpent)}</Fact>
        <Fact label="First order">{day(doc.firstOrderAt)}</Fact>
        <Fact label="Last order">{day(doc.lastOrderAt)}</Fact>
      </Facts>
      <Cards>
        <Section title="Contact">
          <Lines
            rows={[
              ["Name", [doc.firstName, doc.lastName].filter(Boolean).join(" ")],
              ["Phone", phoneLink(doc.phone)],
              ["Email", emailLink(doc.email)],
            ]}
          />
        </Section>
        {addresses.map((address, index) => (
          <AddressCard key={index} title={addresses.length > 1 ? `Address ${index + 1}` : "Address"} address={address} buyerPhone={phone} />
        ))}
      </Cards>
      {orders.length || Number(doc.totalOrders) > 0 ? (
        <Section
          title={
            <span className="flex justify-between gap-3">
              Orders ({orders.length})
              {/* Closing here too: the shell only closes the popup when the page path changes. */}
              <DialogClose className="font-medium text-primary hover:underline" onClick={() => router.push(href)}>
                Open in Orders
              </DialogClose>
            </span>
          }
        >
          {orders.length ? (
            <ul className="divide-y divide-border">
              {orders.map((order) => (
                <li key={order._id}>
                  <button type="button" onClick={() => openRecord("orders", order._id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/50">
                    <span className="flex-1 font-medium">{String(order.orderNumber ?? "Order")}</span>
                    <span className="text-[12px] text-muted-foreground">{day(order.createdAt)}</span>
                    {order.paymentStatus ? status(words(order.paymentStatus)) : null}
                    {order.status ? status(words(order.status)) : null}
                    <span className="w-20 text-right tabular-nums">{money(order.totalAmount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3 text-muted-foreground">No orders found for this phone number.</p>
          )}
        </Section>
      ) : null}
    </Page>
  );
}

const REVIEW_SOURCE: Record<string, string> = { order: "Verified purchase", seller: "Added by seller", link: "Review link" };

function ReviewDetails({ doc, related }: ViewProps) {
  const { openRecord } = useSmol();
  const product = related?.product as (Row & { primaryImage?: string; images?: string[] }) | null | undefined;
  return (
    <Page>
      <Facts>
        <Fact label="Rating">{doc.rating ? `${num(doc.rating)} out of 5` : "—"}</Fact>
        <Fact label="Status">{doc.status === "rejected" ? status("Hidden", "rejected") : !doc.status || doc.status === "approved" ? status("Shown", "approved") : status(title(doc.status), "pending")}</Fact>
        <Fact label="Source">{REVIEW_SOURCE[String(doc.source ?? "order")] ?? title(doc.source)}</Fact>
        <Fact label="Posted">{day(doc.createdAt)}</Fact>
      </Facts>
      <Cards>
        <Section title="Comment">
          <Text>{doc.comment || "No comment."}</Text>
        </Section>
        <RowsCard
          title="Customer"
          rows={[
            ["Name", String(doc.customerName ?? "")],
            ["Phone", phoneLink(doc.customerPhone)],
          ]}
        />
        <Section title="Product">
          {product ? (
            <button type="button" title="Open product" onClick={() => openRecord("products", product._id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50">
              <Photo src={product.primaryImage ?? product.images?.[0]} alt="" className="size-14 shrink-0 rounded-md border border-border object-cover" />
              <span className="min-w-0 break-words font-medium">{String(product.name ?? "Product")}</span>
            </button>
          ) : (
            <p className="px-4 py-3 text-muted-foreground">{doc.productId ? "This product no longer exists." : "About the store"}</p>
          )}
        </Section>
        {doc.orderId ? (
          <Section title="Order">
            <p className="px-4 py-3">
              <OrderButton id={doc.orderId} />
            </p>
          </Section>
        ) : null}
      </Cards>
    </Page>
  );
}

function CouponDetails({ doc, related }: ViewProps) {
  const names = new Map(list<Row>(related?.products).map((product) => [product._id, String(product.name ?? "Product")]));
  const productNames = (ids: unknown) => {
    const all = list<string>(ids);
    const known = all.flatMap((id) => names.get(id) ?? []);
    const rest = all.length - known.length;
    return [known.join(", "), rest ? `${rest} more ${rest > 1 ? "products" : "product"}` : ""].filter(Boolean).join(", and ");
  };
  const value = Number(doc.discountValue ?? 0);
  const discount = doc.discountType === "free_shipping" ? "Free delivery" : doc.discountType === "percentage" ? `${num(value)}% off` : `${money(value)} off`;
  const state = doc.deletedAt ? "Deleted" : doc.active === false ? "Off" : doc.expiresAt && isPast(doc.expiresAt) ? "Expired" : doc.startsAt && !isPast(doc.startsAt) ? "Not started" : "Active";
  const share = doc.share as { affiliateName?: string; showSales?: boolean; createdAt?: string } | undefined;
  const applies: LineRows = [
    ["Products", productNames(doc.productIds)],
    ["Categories", list<string>(doc.categories).join(", ")],
    ["Not on products", productNames(doc.excludeProductIds)],
    ["Not on categories", list<string>(doc.excludeCategories).join(", ")],
  ];
  const flag = (on: unknown) => <YesNo on={on === true} />;
  return (
    <Page>
      <Facts>
        <Fact label="Discount">{discount}</Fact>
        <Fact label="Used">{doc.maxRedemptions ? `${num(doc.redemptionCount)} of ${num(doc.maxRedemptions)}` : num(doc.redemptionCount)}</Fact>
        <Fact label="Status">{status(state, state === "Not started" || state === "Off" ? "paused" : state)}</Fact>
        <Fact label="Expires" note={doc.startsAt ? `Starts ${day(doc.startsAt)}` : null}>{doc.expiresAt ? day(doc.expiresAt) : "Never"}</Fact>
      </Facts>
      <Cards>
        <Section title="Rules">
          <Lines
            rows={[
              ["Minimum order", doc.minimumOrder ? money(doc.minimumOrder) : null],
              ["Max discount", doc.maxDiscount ? money(doc.maxDiscount) : null],
              ["Minimum items", doc.minQuantity ? num(doc.minQuantity) : null],
              ["Uses per buyer", num(doc.maxRedemptionsPerCustomer ?? 1)],
              ["New buyers only", flag(doc.newCustomerOnly)],
              ["Prepaid only", flag(doc.prepaidOnly)],
              ["Skips sale items", flag(doc.excludeSaleItems)],
              ["Applies by itself", flag(doc.autoApply)],
              ["Hidden", flag(doc.hidden)],
            ]}
          />
        </Section>
        <Section title="Applies to">{filled(applies.slice(0, 2)).length ? <Lines rows={applies} /> : <Lines rows={[["Products", "All products"], ...applies.slice(2)]} />}</Section>
        {doc.description ? (
          <Section title="Description">
            <Text>{doc.description}</Text>
          </Section>
        ) : null}
        {share ? (
          <Section title="Affiliate">
            <Lines
              rows={[
                ["Name", share.affiliateName || "Not given"],
                ["Sees sales", <YesNo key="s" on={share.showSales === true} />],
                ["Shared on", optionalDay(share.createdAt)],
              ]}
            />
          </Section>
        ) : null}
      </Cards>
    </Page>
  );
}

const CREDIT_TYPE: Record<string, string> = { grant: "Plan credits", charge: "Charge", refund: "Refund", topup: "Top-up", adjustment: "Adjustment" };
const CREDIT_ACTION: Record<string, string> = {
  order_band_charge: "Order charge",
  order_confirmation_whatsapp: "Order confirmation on WhatsApp",
  order_tracking_whatsapp: "Tracking update on WhatsApp",
  seller_order_alert_whatsapp: "New order alert on WhatsApp",
  abandoned_cart_unlock: "Saw who left a cart",
  cart_reminder_whatsapp: "Cart reminder on WhatsApp",
  admin_credit_adjustment: "Changed by an admin",
};

function CreditDetails({ doc }: ViewProps) {
  const data = (doc.metadata ?? {}) as Partial<Record<"action" | "orderId" | "orderNumber" | "packKey" | "planKey" | "gatewayOrderId" | "credits" | "by", string>>;
  const amount = Number(doc.amount ?? 0);
  const reason = String(doc.reason ?? "");
  const reasonText = reason === data.action || reason === data.orderNumber ? "" : (CREDIT_ACTION[reason] ?? (/^[a-z0-9_]+$/.test(reason) ? title(reason) : reason));
  return (
    <Page>
      <Facts>
        <Fact label="Credits">
          <span className={amount < 0 ? "text-destructive" : undefined}>{amount > 0 ? "+" : amount < 0 ? "−" : ""}{num(Math.abs(amount))}</span>
        </Fact>
        <Fact label="Balance after">{num(doc.balanceAfter)}</Fact>
        <Fact label="Type">{CREDIT_TYPE[String(doc.type)] ?? (title(doc.type) || "—")}</Fact>
        <Fact label="When">{fmtDate(doc.createdAt)}</Fact>
      </Facts>
      <Cards>
        <RowsCard
          title="What it was for"
          rows={[
            ["Action", data.action ? (CREDIT_ACTION[data.action] ?? title(data.action)) : null],
            ["Reason", reasonText],
            ["Credits kept", data.credits !== undefined && data.credits !== null ? num(data.credits) : null],
          ]}
        />
        <RowsCard
          title="Linked to"
          rows={[
            ["Order", data.orderId ? <OrderButton key="o" id={data.orderId}>{data.orderNumber}</OrderButton> : data.orderNumber],
            ["Pack", title(data.packKey)],
            ["Plan", title(data.planKey)],
            ["Gateway ID", copyable("Gateway ID", data.gatewayOrderId)],
            ["Done by", emailLink(data.by)],
          ]}
        />
      </Cards>
    </Page>
  );
}

function BillingDetails({ doc }: ViewProps) {
  const bill = (doc.billTo ?? {}) as Partial<Record<"storeName" | "legalName" | "gstin" | "address" | "pincode" | "stateCode", string>>;
  const subscription = doc.kind === "subscription";
  return (
    <Page>
      <Facts>
        <Fact label="Amount">{money(doc.amount)}</Fact>
        <Fact label="Credits">{num(doc.creditsToGrant)}</Fact>
        <Fact label="Status">{doc.status ? status(title(doc.status), String(doc.status)) : "—"}</Fact>
        <Fact label="Created">{fmtDate(doc.createdAt)}</Fact>
      </Facts>
      <Cards>
        <RowsCard
          title={subscription ? "Plan" : "Credit pack"}
          rows={[
            ["Kind", subscription ? "Subscription" : "Credit pack"],
            ["Name", title(subscription ? doc.planKey : doc.packKey)],
            ["Billed", doc.billingCycle === "annual" ? "Yearly" : doc.billingCycle === "monthly" ? "Monthly" : null],
          ]}
        />
        <RowsCard
          title="Payment"
          rows={[
            [subscription ? "Subscription ID" : "Gateway order", copyable("Gateway order", doc.gatewayOrderId)],
            ["Payment ID", copyable("Payment ID", doc.gatewayPaymentId)],
            ["Invoice", copyable("Invoice number", doc.invoiceNumber)],
            ["Invoice date", optionalDay(doc.invoicedAt)],
          ]}
        />
        <RowsCard
          title="Bill to"
          rows={[
            ["Store", bill.storeName],
            ["Legal name", bill.legalName],
            ["GSTIN", copyable("GSTIN", bill.gstin)],
            ["Address", bill.address],
            ["PIN code", bill.pincode],
            ["State code", bill.stateCode],
          ]}
        />
      </Cards>
    </Page>
  );
}

function JsonButtons({ value, name, date }: { value: unknown; name: string; date: unknown }) {
  const json = () => JSON.stringify(value, null, 2);
  const download = () => {
    const url = URL.createObjectURL(new Blob([json()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name.replace(/[\\/:*?"<>|]+/g, "-")}-layout-${fmtDate(date || new Date(), "yyyy-MM-dd")}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const copy = () =>
    void navigator.clipboard.writeText(json()).then(
      () => toast.success("Layout copied"),
      () => toast.error("Could not copy"),
    );
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button size="sm" variant="secondary" onClick={copy}>
        <Copy className="size-3.5" /> Copy JSON
      </Button>
      <Button size="sm" variant="secondary" onClick={download}>
        <Download className="size-3.5" /> Download JSON
      </Button>
    </div>
  );
}

interface LayoutPage {
  enabled?: boolean;
  title?: string;
  sections?: { type?: string; visible?: boolean }[];
}

type Layout = { theme?: string; version?: number; pages?: Record<string, LayoutPage | null> };

const pageCards = (layout: Layout | undefined) =>
  Object.entries(layout?.pages ?? {}).map(([key, page]) => {
    const sections = list<NonNullable<LayoutPage["sections"]>[number]>(page?.sections);
    return (
      <Section key={key} title={`${page?.title || title(key)} page${page?.enabled === false ? " (off)" : ""}`}>
        {sections.length ? (
          <ol className="divide-y divide-border">
            {sections.map((section, index) => (
              <li key={index} className="flex items-center gap-3 px-4 py-2">
                <span className="w-5 text-muted-foreground tabular-nums">{index + 1}</span>
                <span className="min-w-0 flex-1 break-words font-medium">{title(section?.type) || "Section"}</span>
                {section?.visible === false ? <Badge variant="outline">Hidden</Badge> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="px-4 py-3 text-muted-foreground">No sections.</p>
        )}
      </Section>
    );
  });

function LayoutDetails({ doc }: ViewProps) {
  const { storeName } = useSmol();
  const layout = (doc.layout ?? undefined) as Layout | undefined;
  return (
    <Page>
      <Facts>
        <Fact label="Theme">{title(layout?.theme) || "—"}</Fact>
        <Fact label="Version">{layout?.version ?? "—"}</Fact>
        <Fact label="Pages">{num(Object.keys(layout?.pages ?? {}).length)}</Fact>
        <Fact label="Saved">{fmtDate(doc.createdAt)}</Fact>
      </Facts>
      {layout ? <JsonButtons value={layout} name={doc.storeId ? storeName(String(doc.storeId)) : "store"} date={doc.createdAt} /> : null}
      <Cards>{pageCards(layout)}</Cards>
    </Page>
  );
}

function ThemeDetails({ doc }: ViewProps) {
  const tokens = Object.entries((doc.tokens ?? {}) as Record<string, unknown>).filter(([, value]) => typeof value === "string" && value);
  const colours = tokens.filter(([key]) => key.endsWith("Color"));
  const photos = [...new Set([doc.previewImage, ...list<string>(doc.previewImages)])].filter(httpUrl) as string[];
  const starter = (doc.starterLayout ?? undefined) as Layout | undefined;
  const name = String(doc.label ?? doc.themeName ?? "theme");
  return (
    <Page>
      <Facts>
        <Fact label="Theme picker">{doc.hidden === true ? "Hidden" : "Shown"}</Fact>
        <Fact label="Page editor">{doc.composable === true ? "Yes" : "No"}</Fact>
        <Fact label="Position">{num(doc.sortOrder ?? 100)}</Fact>
        <Fact label="Last changed">{day(doc.updatedAt)}</Fact>
      </Facts>
      {starter ? <JsonButtons value={starter} name={name} date={doc.updatedAt} /> : null}
      <Cards>
        <RowsCard
          title="About"
          rows={[
            ["Description", String(doc.description ?? "")],
            ["Best for", list<string>(doc.bestFor).map(title).join(", ")],
            ["Traits", list<string>(doc.traits).join(", ")],
            ["Seller can edit", list<{ label?: string }>(doc.fields).map((field) => field.label).filter(Boolean).join(", ")],
          ]}
        />
        {tokens.length ? (
          <Section title="Colours and style">
            {colours.length ? (
              <ul className="grid grid-cols-2 gap-3 px-4 py-3">
                {colours.map(([key, value]) => (
                  <li key={key} className="flex items-center gap-2">
                    <span className="size-8 shrink-0 rounded-md border border-border" style={{ backgroundColor: String(value) }} />
                    <span className="min-w-0">
                      <span className="block text-[12px] text-muted-foreground">{title(key.replace("Color", ""))}</span>
                      <CopyValue label="Colour" value={String(value)} className="break-all text-left font-medium" />
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {tokens.length > colours.length ? (
              <Lines rows={tokens.filter(([key]) => !key.endsWith("Color")).map(([key, value]) => [title(key), String(value).split(",")[0]?.replace(/'/g, "")])} />
            ) : null}
          </Section>
        ) : null}
        {photos.length ? (
          <Section title="Preview">
            <div className="grid gap-3 p-4">
              {photos.map((photo) => (
                <a key={photo} href={photo} target="_blank" rel="noreferrer" title="Open full size">
                  <Photo src={photo} alt={name} className="max-h-72 w-full rounded-md object-contain" />
                </a>
              ))}
            </div>
          </Section>
        ) : null}
        {pageCards(starter)}
      </Cards>
    </Page>
  );
}

function AnnouncementDetails({ doc }: ViewProps) {
  const target = String(doc.linkUrl ?? "");
  const link = httpUrl(target);
  const image = httpUrl(doc.imageUrl);
  return (
    <Page>
      <Facts>
        <Fact label="Type">{title(doc.type) || "—"}</Fact>
        <Fact label="Published">
          <YesNo on={doc.published === true} />
        </Fact>
        <Fact label="Released">{day(doc.releasedAt)}</Fact>
        <Fact label="Last changed">{day(doc.updatedAt)}</Fact>
      </Facts>
      <Cards>
        <Section title="Message">
          <Text>{doc.content || "No message."}</Text>
        </Section>
        {/* App paths like /seller/... are shown as text: they only work inside the seller app. */}
        {target ? (
          <RowsCard
            title="Link"
            rows={[
              ["Label", String(doc.linkLabel || "Not given")],
              ["Goes to", link ? <OpenLink key="link" href={link}>{link}</OpenLink> : target],
            ]}
          />
        ) : null}
        {image ? (
          <Section title="Image">
            <div className="p-4">
              <Photo src={image} alt="" className="max-h-72 w-full rounded-md object-contain" />
            </div>
          </Section>
        ) : null}
      </Cards>
    </Page>
  );
}

/** Feature requests and contact messages. */
function MessageDetails({ doc }: ViewProps) {
  const { storeName } = useSmol();
  const contact = doc.topic !== undefined || doc.message !== undefined;
  return (
    <Page>
      <Facts>
        <Fact label="Status" note={optionalDay(doc.resolvedAt)}>{doc.resolvedAt ? status("Resolved", "approved") : status("Open", "pending")}</Fact>
        {doc.topic ? <Fact label="Topic">{String(doc.topic)}</Fact> : null}
        <Fact label="Received">{fmtDate(doc.createdAt)}</Fact>
      </Facts>
      <Cards>
        <Section title={contact ? "Message" : "Description"}>
          <Text>{doc.message || doc.description || "Nothing written."}</Text>
        </Section>
        <RowsCard
          title="Seller contact"
          rows={[
            ["Store", String(doc.storeName || (doc.storeId ? storeName(String(doc.storeId)) : ""))],
            ["Phone", phoneLink(doc.phone)],
            ["Email", emailLink(doc.email)],
          ]}
        />
      </Cards>
    </Page>
  );
}

/** A saved change in words: nested values joined, raw ids left out. */
function readable(value: unknown): string {
  if (value === null || value === undefined || value === "") return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return value.map(readable).join(", ") || "none";
  if (typeof value === "object") {
    return Object.entries(value).map(([key, inner]) => `${title(key)}: ${readable(inner)}`).join("; ") || "none";
  }
  const text = String(value);
  if (/^[a-f\d]{24}$/i.test(text)) return "a record";
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) return fmtDate(text);
  return (KYC_DOCUMENTS as Record<string, string>)[text] ?? text;
}

function ActionDetails({ doc }: ViewProps) {
  const detail = Object.entries((doc.detail ?? {}) as Record<string, unknown>);
  return (
    <Page>
      <Facts>
        <Fact label="Action">{title(doc.action) || "—"}</Fact>
        <Fact label="By">{emailLink(doc.by) ?? "—"}</Fact>
        <Fact label="When">{fmtDate(doc.createdAt)}</Fact>
        {doc.phone ? <Fact label="Phone">{phoneLink(doc.phone)}</Fact> : null}
      </Facts>
      <Cards>
        {doc.reason ? (
          <Section title="Reason">
            <Text>{doc.reason}</Text>
          </Section>
        ) : null}
        <RowsCard title="Details" rows={detail.map(([key, value]) => [title(key), readable(value)])} />
        {doc.orderId ? (
          <Section title="Order">
            <p className="px-4 py-3">
              <OrderButton id={doc.orderId} />
            </p>
          </Section>
        ) : null}
      </Cards>
    </Page>
  );
}

/** Never shows the code itself. */
function OtpDetails({ doc }: ViewProps) {
  const expired = doc.expiresAt ? isPast(doc.expiresAt) : false;
  const state = doc.status === "VERIFIED" || doc.verifiedAt ? "Used" : doc.status === "EXPIRED" || expired ? "Expired" : "Waiting";
  return (
    <Page>
      <Facts>
        <Fact label="Phone">{phoneLink(doc.phoneNumber)}</Fact>
        <Fact label="Status" note={doc.attempts ? `${num(doc.attempts)} wrong tries` : null}>
          {status(state, state === "Used" ? "verified" : state === "Waiting" ? "pending" : "expired")}
        </Fact>
        <Fact label="Sent">{fmtDate(doc.createdAt)}</Fact>
        <Fact label="Expires">{fmtDate(doc.expiresAt)}</Fact>
      </Facts>
    </Page>
  );
}

function EmailBudgetDetails({ doc }: ViewProps) {
  return (
    <Page>
      <Facts>
        <Fact label="Day">{day(doc.day)}</Fact>
        <Fact label="Emails sent">{num(doc.sent)}</Fact>
        <Fact label="Started">{fmtDate(doc.createdAt)}</Fact>
      </Facts>
    </Page>
  );
}

// Sellers open their own page, so they have no popup layout.
const VIEWS: Partial<Record<SmolCollectionName, React.ComponentType<ViewProps>>> = {
  products: ProductDetails,
  orders: OrderView,
  customers: CustomerDetails,
  reviews: ReviewDetails,
  coupons: CouponDetails,
  credittransactions: CreditDetails,
  billingorders: BillingDetails,
  storelayoutrevisions: LayoutDetails,
  themes: ThemeDetails,
  announcements: AnnouncementDetails,
  featurerequests: MessageDetails,
  contacts: MessageDetails,
  adminactions: ActionDetails,
  otps: OtpDetails,
  emailbudgets: EmailBudgetDetails,
};

export function recordDetails(name: SmolCollectionName, doc: Row, related: Record<string, unknown> | null): React.ReactNode {
  const View = VIEWS[name];
  return View ? <View key={String(doc._id)} doc={doc} related={related} /> : null;
}
