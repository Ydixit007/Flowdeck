"use client";

import * as React from "react";
import { toast } from "sonner";
import { Ban, Eye, IdCard, LogOut, MoreHorizontal, PauseCircle, Pencil, Power, RefreshCw, ShieldCheck, ShieldOff, SlidersHorizontal, Trash2, Unlink } from "lucide-react";
import { api } from "@/lib/client/api";
import { KYC_DOCUMENTS, SMOL_PLAN_ORDER } from "@/lib/smol-config";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Panel, Select, badgeVariant, fmtDate, useSmolFetch, type Row } from "@/components/smol/smol-ui";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { EMAIL_SETTINGS_URL, FeatureAccess, OtpLimit, type EmailSetting } from "@/components/smol/admin-tools";

type Op = { op: "action" | "plan" | "credits" | "edit" | "domain"; [key: string]: unknown };
interface Confirm {
  title: string;
  description: string;
  label: string;
  body: Op;
  done: string;
  /** Asks for a reason the seller will read. */
  reason?: "required" | "optional";
  /** Lists the documents to ask for in the mail. */
  documents?: "required" | "optional";
}

/** The backend's email key for each store action; a forced logout has none. */
const ACTION_EMAIL: Record<string, string> = {
  hold: "account.held",
  release: "account.released",
  kyc: "account.kyc",
  disable: "account.disabled",
  enable: "account.enabled",
  block: "account.blocked",
  unblock: "account.unblocked",
  ban: "account.banned",
  allow_resignup: "account.deleted",
};

/** Superadmin seller controls (header actions, Admin tab panel, dialogs); every change runs through the backend's admin API. */
export function useSellerControls({ id, doc, onChanged, erase }: { id: string; doc: Row; onChanged: () => void; erase: React.ReactNode }) {
  const credits = (doc.credits ?? {}) as { plan?: string; subscriptionProvider?: string; subscriptionTermEnd?: string };
  const customDomain = (doc.customDomain ?? null) as { hostname?: string; status?: string; error?: string } | null;
  const deletion = (doc.deletion ?? null) as { at?: string; mode?: string; by?: string; releasedPhone?: string } | null;
  const disabled = doc.status === "disabled";
  const blocked = doc.loginBlocked === true;
  const held = doc.ordersHeld === true;
  const name = String(doc.storeName ?? "this seller");

  const [busy, setBusy] = React.useState(false);
  const [confirm, openConfirm] = React.useState<Confirm | null>(null);
  const [note, setNote] = React.useState("");
  const [documents, setDocuments] = React.useState<string[]>(["pan"]);
  const setConfirm = (next: Confirm | null) => {
    openConfirm(next);
    setNote("");
    setDocuments(["pan"]);
  };
  const [plan, setPlan] = React.useState(credits.plan ?? "free");
  const [endsAt, setEndsAt] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [mode, setMode] = React.useState<"allow_resignup" | "ban">("allow_resignup");
  const [editing, setEditing] = React.useState(false);
  const [features, setFeatures] = React.useState(false);
  const emails = useSmolFetch<EmailSetting[]>(confirm || deleting ? EMAIL_SETTINGS_URL : null).data;
  const emailKey = deleting ? ACTION_EMAIL[mode] : confirm?.body.op === "action" ? ACTION_EMAIL[String(confirm.body.action)] : undefined;
  const emailOn = emails?.find((row) => row.key === emailKey)?.enabled;
  const emailNote = emailOn === undefined ? "" : emailOn ? " The seller gets an email." : " No email goes to the seller: it is off in Email settings.";

  const run = async ({ op, ...body }: Op, done: string) => {
    setBusy(true);
    try {
      const { email } = (await api.post<{ email?: { sent: boolean; reason?: string } } | null>(`/api/smol/admin/stores/${id}/${op}`, body)) ?? {};
      if (email && !email.sent && email.reason !== "turned_off") toast.warning(`${done}, but the email to the seller did not go out (${email.reason ?? "unknown"})`);
      else toast.success(email?.sent ? `${done}. Seller emailed` : done);
      setConfirm(null);
      setDeleting(false);
      setEditing(false);
      onChanged();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not apply");
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (deletion) {
    return {
      actions: null,
      decide: null,
      dialogs: null,
      panel: (
      <Panel title="Deleted" description={`Soft-deleted ${fmtDate(deletion.at, "d MMM yyyy")}${deletion.by ? ` by ${deletion.by}` : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]">
          <p className="text-muted-foreground">
            {deletion.mode === "ban"
              ? `Number ${String(doc.phone)} is banned from signing up again.`
              : `Number ${deletion.releasedPhone ?? "?"} was released and can sign up again.`}{" "}
            Images are cleared 7 days after deletion. Other data is kept.
          </p>
          {erase}
        </div>
      </Panel>
      ),
    };
  }

  // Opened before the request so the popup isn't blocked; the token travels in the URL fragment only.
  const viewAs = async () => {
    const tab = window.open("about:blank", "_blank");
    try {
      const { url } = await api.post<{ url: string }>(`/api/smol/admin/stores/${id}/view`, {});
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      }
    } catch (err) {
      tab?.close();
      toast.error(err instanceof Error ? err.message : "Could not open the dashboard");
    }
  };

  const credit = Number(amount);
  const creditValid = Number.isInteger(credit) && credit !== 0;

  const openDelete = () => {
    setNote("");
    setDeleting(true);
  };
  const confirmLogout = () =>
    setConfirm({ title: `Log ${name} out everywhere?`, description: "Every session ends now. They can sign in again with an OTP.", label: "Log out", body: { op: "action", action: "logout" }, done: "Seller logged out everywhere" });
  const confirmBlock = () =>
    setConfirm(
      blocked
        ? { title: `Unblock ${name}?`, description: "They can request an OTP and sign in again.", label: "Unblock", body: { op: "action", action: "unblock" }, done: "Login unblocked" }
        : {
            title: `Block ${name} from signing in?`,
            description: "No OTP is sent and every session ends until you unblock them. The storefront keeps running.",
            label: "Block",
            body: { op: "action", action: "block" },
            reason: "optional",
            done: "Login blocked",
          },
    );
  const confirmRelease = () =>
    setConfirm({
      title: `Allow orders for ${name}?`,
      description: "Buyers can order again. Allow this only if the seller looks genuine: the scam check won't pause this store by itself again.",
      label: "Allow orders",
      body: { op: "action", action: "release" },
      done: `${name} can take orders again`,
    });
  const confirmHold = () =>
    setConfirm({
      title: `Pause orders for ${name}?`,
      description: "Buyers can still see the store but can't place new orders. The seller sees \"Your store is under review\" on their dashboard. You can allow orders again any time.",
      label: "Pause orders",
      body: { op: "action", action: "hold" },
      reason: "required",
      documents: "optional",
      done: `Orders paused for ${name}`,
    });
  const confirmKyc = () =>
    setConfirm({
      title: `Ask ${name} for KYC?`,
      description: `Asks the seller to reply with the documents you tick. ${held ? "Orders stay paused." : "This does not pause orders."}`,
      label: "Send email",
      body: { op: "action", action: "kyc" },
      reason: "optional",
      documents: "required",
      done: `Asked ${name} for KYC`,
    });
  const confirmStatus = () =>
    setConfirm(
      disabled
        ? { title: `Enable ${name}?`, description: `The storefront comes back and checkout reopens.${held ? " This also ends the pause on orders." : ""}`, label: "Enable", body: { op: "action", action: "enable" }, done: `${name} enabled` }
        : {
            title: `Disable ${name}?`,
            description: "The storefront shows \"store unavailable\" and checkout is refused. Data is kept and the seller can still sign in.",
            label: "Disable",
            body: { op: "action", action: "disable" },
            reason: "optional",
            done: `${name} disabled`,
          },
    );

  const markGenuine = async () => {
    setBusy(true);
    try {
      await api.post(`/api/smol/stores/${id}/notes`, { op: "genuine" });
      toast.success(`${name} marked genuine`);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  /** The review panel's decision buttons. */
  const decide = (
    <>
      <Button size="sm" disabled={busy} onClick={held ? confirmRelease : () => void markGenuine()}>
        <ShieldCheck /> {held ? "Allow orders" : "Looks genuine"}
      </Button>
      <Button size="sm" variant="secondary" disabled={busy} onClick={confirmKyc}>
        <IdCard /> Ask for KYC
      </Button>
      {held ? null : (
        <Button size="sm" variant="secondary" disabled={busy} onClick={confirmHold}>
          <PauseCircle /> Pause orders
        </Button>
      )}
      <Button size="sm" variant="destructive" disabled={busy} onClick={confirmStatus}>
        <Power /> Disable store
      </Button>
    </>
  );

  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" disabled={busy || blocked} onClick={() => void viewAs()} title={blocked ? "Unblock login first" : "Read-only, 15 minutes, opens in a new tab"}>
        <Eye /> View as seller
      </Button>
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(true)}>
        <Pencil /> Edit
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="secondary" disabled={busy} aria-label="More actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => setFeatures(true)}>
            <SlidersHorizontal /> Feature access
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={confirmLogout}>
            <LogOut /> Force logout
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={confirmBlock}>
            {blocked ? <ShieldOff /> : <Ban />} {blocked ? "Unblock login" : "Block login"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={confirmKyc}>
            <IdCard /> Ask for KYC
          </DropdownMenuItem>
          {disabled ? null : (
            <DropdownMenuItem onSelect={held ? confirmRelease : confirmHold}>
              {held ? <ShieldCheck /> : <PauseCircle />} {held ? "Allow orders" : "Pause orders"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={confirmStatus}>
            <Power /> {disabled ? "Enable store" : "Disable store"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={openDelete}>
            <Trash2 /> Delete seller
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  const panel = (
    <Panel title="Admin controls" description="Changes apply at once and are recorded in the admin log.">
      <div className="divide-y divide-border text-[13px]">
        <div className="grid gap-5 p-4 md:grid-cols-2">
          <Section
            title="Plan"
            hint={
              credits.subscriptionProvider === "admin"
                ? `Set by an admin${credits.subscriptionTermEnd ? `, ends ${fmtDate(credits.subscriptionTermEnd, "d MMM yyyy")}` : ", no end date"}.`
                : "Grants the plan's monthly credits now; no charge."
            }
          >
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void run({ op: "plan", plan, endsAt: endsAt ? new Date(`${endsAt}T23:59:59.999+05:30`).toISOString() : null }, `Plan set to ${plan}`);
              }}
            >
              <Select value={plan} onChange={(event) => setPlan(event.target.value)} aria-label="Plan">
                {SMOL_PLAN_ORDER.map((key) => (
                  <option key={key} value={key}>
                    {key}
                  </option>
                ))}
              </Select>
              {plan !== "free" ? (
                <Label className="inline-flex items-center gap-1.5 font-normal text-muted-foreground">
                  until
                  <Input type="date" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="h-8 w-36" aria-label="Plan end date (optional)" />
                </Label>
              ) : null}
              <Button size="sm" type="submit" disabled={busy}>
                Apply
              </Button>
            </form>
          </Section>

          <Section title="Credits" hint="Added credits never expire. The balance can't go below 0.">
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void run({ op: "credits", amount: credit, reason: reason.trim() || undefined }, `${credit > 0 ? "Added" : "Removed"} ${Math.abs(credit)} credits`).then(
                  (ok) => ok && (setAmount(""), setReason("")),
                );
              }}
            >
              <Input type="number" step={1} value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="+500 or -200" className="h-8 w-28" aria-label="Credits to add or remove" />
              <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason (optional)" maxLength={200} className="h-8 w-auto min-w-32 flex-1" aria-label="Reason" />
              <Button size="sm" type="submit" disabled={busy || !creditValid}>
                Apply
              </Button>
            </form>
          </Section>
        </div>

        <div className="grid gap-5 p-4 md:grid-cols-2">
          <Section title="Feature access" hint="Grant features above the seller's plan.">
            <Button size="sm" variant="secondary" onClick={() => setFeatures(true)}>
              <SlidersHorizontal /> Manage features
            </Button>
          </Section>
          <Section title="OTP limit">
            <OtpLimit phone={String(doc.phone ?? "")} />
          </Section>
          {customDomain?.hostname ? (
            <Section title="Custom domain" hint={customDomain.error}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{customDomain.hostname}</span>
                <Badge variant={badgeVariant(String(customDomain.status))}>{String(customDomain.status)}</Badge>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run({ op: "domain", action: "recheck" }, "Domain re-checked")}>
                  <RefreshCw /> Re-check
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  disabled={busy}
                  onClick={() =>
                    setConfirm({
                      title: `Remove ${customDomain.hostname}?`,
                      description: "The custom domain stops serving the store at once and the seller has to connect it again. The subdomain keeps working.",
                      label: "Remove domain",
                      body: { op: "domain", action: "remove" },
                      done: "Custom domain removed",
                    })
                  }
                >
                  <Unlink /> Remove
                </Button>
              </div>
            </Section>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <div className="mr-auto min-w-0">
            <p className="font-medium text-destructive">Danger zone</p>
            <p className="text-[12px] text-muted-foreground">Logout, block and delete end the seller&apos;s sessions on every device.</p>
          </div>
          <Button size="sm" variant="secondary" disabled={busy} onClick={confirmStatus}>
            <Power /> {disabled ? "Enable store" : "Disable store"}
          </Button>
          <Button size="sm" variant="destructive" disabled={busy} onClick={openDelete}>
            <Trash2 /> Delete seller
          </Button>
          {erase}
        </div>
      </div>

    </Panel>
  );

  const dialogs = (
    <>
      <Dialog open={!!confirm} onOpenChange={(open) => !open && !busy && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
            <DialogDescription>
              {confirm?.description}
              {emailNote}
            </DialogDescription>
          </DialogHeader>
          {confirm?.reason ? (
            <DialogBody className="space-y-3 text-[13px]">
              <ReasonField value={note} onChange={setNote} required={confirm.reason === "required"} emailed={emailOn !== false} />
              {confirm.documents && emailOn !== false ? (
                <fieldset className="space-y-1.5">
                  <legend className="mb-1.5 font-medium">Documents to ask for{confirm.documents === "optional" ? " (optional)" : ""}</legend>
                  {Object.entries(KYC_DOCUMENTS).map(([key, label]) => (
                    <label key={key} className="flex cursor-pointer items-start gap-2">
                      <input
                        type="checkbox"
                        checked={documents.includes(key)}
                        onChange={(event) => setDocuments((prev) => (event.target.checked ? [...prev, key] : prev.filter((k) => k !== key)))}
                        className="mt-0.5"
                      />
                      {label}
                    </label>
                  ))}
                  <p className="text-[12px] text-muted-foreground">The seller replies to support@smolbusiness.in.</p>
                </fieldset>
              ) : null}
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={() => confirm && void run({ ...confirm.body, ...(note.trim() ? { reason: note.trim() } : {}), ...(confirm.documents ? { documents: emailOn === false ? [] : documents } : {}) }, confirm.done)}
              disabled={(confirm?.reason === "required" && !note.trim()) || (confirm?.documents === "required" && !documents.length)}
              loading={busy}
            >
              {confirm?.label}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={features} onOpenChange={setFeatures}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Feature access</DialogTitle>
            <DialogDescription>Grants sit on top of {name}&apos;s plan and apply at once. Features the plan includes are locked on.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <FeatureAccess id={id} />
          </DialogBody>
        </DialogContent>
      </Dialog>

      <EditDetails open={editing} doc={doc} busy={busy} onClose={() => setEditing(false)} onSave={(body) => void run({ op: "edit", ...body }, "Details saved")} />

      <Dialog open={deleting} onOpenChange={(open) => !busy && setDeleting(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {name}?</DialogTitle>
            <DialogDescription>
              The store disappears for the seller and buyers and every session ends. Images are cleared after 7 days and cannot be brought back. Other data is kept, and a gateway subscription is cancelled. Payment screenshots stay.{emailNote} Use Erase all data for a real removal request.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-2 text-[13px]" role="radiogroup" aria-label="Phone number">
            {(
              [
                ["allow_resignup", "Allow re-signup", "The phone number can create a new store."],
                ["ban", "Ban", "The phone number can never sign up or sign in again."],
              ] as const
            ).map(([value, label, hint]) => (
              <label key={value} className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-2.5 has-[:checked]:border-primary">
                <input type="radio" name="delete-mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-0.5" />
                <span>
                  <span className="font-medium">{label}</span>
                  <span className="block text-[12px] text-muted-foreground">{hint}</span>
                </span>
              </label>
            ))}
            {mode === "ban" ? <ReasonField value={note} onChange={setNote} emailed={emailOn !== false} /> : null}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void run({ op: "action", action: "delete", mode, ...(mode === "ban" && note.trim() ? { reason: note.trim() } : {}) }, `${name} deleted`)} loading={busy}>
              Delete seller
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  return { actions, decide, panel, dialogs };
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-2">
      <h3 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
      {hint ? <p className="text-[12px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function ReasonField({ value, onChange, required, emailed }: { value: string; onChange: (value: string) => void; required?: boolean; emailed: boolean }) {
  return (
    <div className="space-y-1">
      <Label htmlFor="seller-reason">Reason{required ? "" : " (optional)"}</Label>
      <Textarea id="seller-reason" value={value} onChange={(event) => onChange(event.target.value)} maxLength={300} rows={3} placeholder="Your products do not say what the buyer gets." />
      <p className="text-[12px] text-muted-foreground">{emailed ? "The seller will read this in the email." : "Only admins see this."}</p>
    </div>
  );
}

const DETAIL_FIELDS = [
  ["storeName", "Store name", "text"],
  ["domain", "Subdomain", "text"],
  ["phone", "Phone (login)", "tel"],
  ["email", "Email", "email"],
] as const;

/** Phone, email, store name and subdomain (SMOL-413); only changed fields are sent. */
function EditDetails({ open, doc, busy, onClose, onSave }: { open: boolean; doc: Row; busy: boolean; onClose: () => void; onSave: (body: Record<string, string>) => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const changed = Object.fromEntries(
              DETAIL_FIELDS.map(([key]): [string, string] => [key, String(form.get(key) ?? "").trim()]).filter(([key, value]) => value && value !== String(doc[key] ?? "")),
            );
            const reason = String(form.get("reason") ?? "").trim();
            onSave({ ...changed, ...(reason ? { reason } : {}) });
          }}
        >
          <DialogHeader>
            <DialogTitle>Edit details</DialogTitle>
            <DialogDescription>A new phone number logs the seller out everywhere. The old subdomain keeps redirecting buyers.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-3 text-[13px]">
            {DETAIL_FIELDS.map(([key, label, type]) => (
              <div key={key} className="space-y-1">
                <Label htmlFor={`edit-${key}`}>{label}</Label>
                <Input id={`edit-${key}`} name={key} type={type} defaultValue={String(doc[key] ?? "")} required />
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="edit-reason">Reason (optional)</Label>
              <Input id="edit-reason" name="reason" maxLength={300} />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
