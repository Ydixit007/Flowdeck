"use client";

import * as React from "react";
import { toast } from "sonner";
import { Eye, EyeOff, Pencil } from "lucide-react";
import { api } from "@/lib/client/api";
import { SMOL_ORDER_NEXT, type SmolCollectionName } from "@/lib/smol-config";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AnnouncementDialog } from "@/components/smol/collection-view";
import { Badge } from "@/components/ui/badge";
import { CopyValue, badgeVariant, fmtDate, money, useSmol, useSmolFetch, type Row } from "@/components/smol/smol-ui";

/** Superadmin actions on an open record: orders (SMOL-412) and announcements (SMOL-416). */
export function RecordActions({ name, doc, related, onChanged }: { name: SmolCollectionName; doc: Row; related: Record<string, unknown> | null; onChanged: () => void }) {
  const { role } = useSmol();
  if (role !== "superadmin") return null;
  if (name === "orders")
    return (
      <>
        <PaymentCheck doc={doc} sellerUpi={related?.upi as SellerUpi | undefined} />
        <OrderActions doc={doc} onChanged={onChanged} />
      </>
    );
  if (name === "announcements") return <AnnouncementActions doc={doc} onChanged={onChanged} />;
  return null;
}

interface SellerUpi {
  vpa?: string;
  payeeName?: string;
}

/** The buyer's payment proof beside the seller's UPI ID, so the two can be compared. */
function PaymentCheck({ doc, sellerUpi }: { doc: Row; sellerUpi?: SellerUpi }) {
  const proof = doc.paymentProof as { screenshotUrl?: string; utr?: string; reviewStatus?: string; submittedAt?: string } | undefined;
  const stored = proof?.screenshotUrl;
  const external = !!stored && /^https?:/i.test(stored);
  const { data, error } = useSmolFetch<{ url: string }>(stored && !external ? `/api/smol/admin/orders/${doc._id}/proof` : null);
  const [broken, setBroken] = React.useState(false);
  if (!proof && !sellerUpi?.vpa) return null;

  // A buyer can submit any outside link, so only our own storage loads by itself.
  const url = external ? stored : data?.url;
  const showImage = !!url && !broken && (!external || url.startsWith("https://firebasestorage.googleapis.com/"));
  return (
    <section className="flex flex-wrap items-start gap-4 rounded-md border border-border p-3 text-[13px]" aria-label="Payment check">
      {showImage ? (
        <a href={url} target="_blank" rel="noreferrer" title="Open full size" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link, can't be optimised */}
          <img src={url} alt="Payment screenshot" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="max-h-96 max-w-full rounded-md border border-border sm:max-w-64" />
        </a>
      ) : null}
      <dl className="min-w-0 space-y-2">
        {sellerUpi?.vpa ? (
          <div>
            <dt className="text-[12px] text-muted-foreground">Seller&apos;s UPI ID now</dt>
            <dd className="break-all font-medium">
              <CopyValue label="UPI ID" value={sellerUpi.vpa} />
              {sellerUpi.payeeName ? <span className="font-normal text-muted-foreground"> · {sellerUpi.payeeName}</span> : null}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-[12px] text-muted-foreground">Order total</dt>
          <dd className="font-medium tabular-nums">{money(doc.totalAmount)}</dd>
        </div>
        {proof ? (
          <div>
            <dt className="text-[12px] text-muted-foreground">Payment proof</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <Badge variant={badgeVariant(String(proof.reviewStatus))}>{String(proof.reviewStatus)}</Badge>
              {fmtDate(proof.submittedAt)}
            </dd>
          </div>
        ) : null}
        {proof?.utr ? (
          <div>
            <dt className="text-[12px] text-muted-foreground">UTR</dt>
            <dd className="break-all">
              <CopyValue label="UTR" value={proof.utr} />
            </dd>
          </div>
        ) : null}
        {proof && !showImage ? (
          <p className="text-muted-foreground">
            {!stored ? "No screenshot, only a UTR." : error ? error : url ? <a href={url} target="_blank" rel="noreferrer" className="text-primary hover:underline">Open screenshot link</a> : "Loading screenshot…"}
          </p>
        ) : null}
      </dl>
    </section>
  );
}

interface Pending {
  title: string;
  description: string;
  op: "status" | "paid";
  status?: string;
  danger?: boolean;
}

function OrderActions({ doc, onChanged }: { doc: Row; onChanged: () => void }) {
  const status = String(doc.status ?? "pending");
  const cod = (doc.paymentInfo as { method?: string } | undefined)?.method === "cod";
  const unpaid = doc.paymentStatus === "pending";
  const abandoned = status === "pending" && doc.stockReleased === true;
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  // Unpaid online orders confirm by being marked paid; COD is paid by hand once accepted.
  const canPay = unpaid && (cod ? !["pending", "cancelled", "refunded"].includes(status) : status === "pending");
  const next = (SMOL_ORDER_NEXT[status] ?? []).filter((s) => !(s === "confirmed" && !cod && unpaid));

  const submit = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await api.post(`/api/smol/admin/orders/${doc._id}/${pending.op}`, { status: pending.status, reason: reason.trim() || undefined });
      toast.success(pending.title.replace(/\?$/, ""));
      setPending(null);
      setReason("");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not apply");
    } finally {
      setBusy(false);
    }
  };

  if (!canPay && next.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canPay ? (
        <Button
          size="sm"
          onClick={() =>
            setPending(
              abandoned
                ? { op: "paid", title: "Convert to a paid order?", description: "Re-reserves the stock (refused if an item is out of stock), marks it paid and confirmed, and tells the seller about a new order." }
                : { op: "paid", title: "Mark as paid?", description: cod ? "Records the cash as collected." : "Confirms the order as paid, for example after checking the UPI proof yourself." },
            )
          }
        >
          {abandoned ? "Convert to paid order" : "Mark paid"}
        </Button>
      ) : null}
      {next.map((s) => (
        <Button
          key={s}
          size="sm"
          variant={s === "cancelled" ? "destructive" : "secondary"}
          onClick={() =>
            setPending({
              op: "status",
              status: s,
              danger: s === "cancelled",
              title: s === "cancelled" ? "Cancel this order?" : `Move to ${s}?`,
              description: s === "cancelled" ? "Stock goes back and the buyer sees the reason on their tracking page." : "The buyer is notified as if the seller had done it.",
            })
          }
        >
          {s === "cancelled" ? "Cancel order" : `Move to ${s}`}
        </Button>
      ))}

      <Dialog open={!!pending} onOpenChange={(open) => !open && !busy && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pending?.title}</DialogTitle>
            <DialogDescription>{pending?.description}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-1 text-[13px]">
            <Label htmlFor="order-reason">Reason (optional)</Label>
            <Textarea id="order-reason" value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={300} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPending(null)} disabled={busy}>
              Back
            </Button>
            <Button variant={pending?.danger ? "destructive" : "default"} onClick={() => void submit()} loading={busy}>
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AnnouncementActions({ doc, onChanged }: { doc: Row; onChanged: () => void }) {
  const [editing, setEditing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const published = doc.published === true;

  const togglePublished = async () => {
    setBusy(true);
    try {
      await api.patch(`/api/smol/announcements/${doc._id}`, { published: !published });
      toast.success(published ? "Unpublished" : "Published");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
        <Pencil /> Edit
      </Button>
      <Button size="sm" variant="secondary" onClick={() => void togglePublished()} disabled={busy}>
        {published ? <EyeOff /> : <Eye />} {published ? "Unpublish" : "Publish"}
      </Button>
      <AnnouncementDialog open={editing} onClose={() => setEditing(false)} onSaved={onChanged} initial={doc} />
    </div>
  );
}
