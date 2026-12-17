"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { ArrowLeft, BarChart3, ClipboardCopy, ClipboardPaste, ExternalLink, Eye, MoreHorizontal, PanelRight, Send, Sparkles, Trash2, Undo2 } from "lucide-react";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { KIND_LABEL, aiPrompt, emptyDoc, livePath, parseAiOutput, publishChecklist, saveProblem, slugify, type ContentDoc, type ContentKind } from "@/lib/content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { useSmol, useSmolFetch } from "@/components/smol/smol-ui";
import { BlockEditor } from "./block-editor";
import { ContentPanel, StatusBadge, type PanelTab } from "./content-panel";

const SITE = "https://smolbusiness.in";

export { StatusBadge };

/** Loads an existing page, or starts a new one of `kind`. */
export function ContentEditorPage({ id, kind }: { id: string | null; kind: ContentKind }) {
  const { data, error } = useSmolFetch<ContentDoc>(id ? `/api/smol/content/${id}` : null);
  if (!id) return <ContentEditor initial={emptyDoc(kind)} />;
  if (error) return <EmptyState title="Could not load this page" description={error} />;
  if (!data) return <Skeleton className="m-5 h-[70vh]" />;
  return <ContentEditor key={data._id} initial={data} />;
}

const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "");

function ContentEditor({ initial }: { initial: ContentDoc }) {
  const router = useRouter();
  const { role } = useSmol();
  const [doc, setDoc] = React.useState<ContentDoc>(initial);
  const [saved, setSaved] = React.useState(() => JSON.stringify(initial));
  const [slugTouched, setSlugTouched] = React.useState(!!initial._id);
  const [busy, setBusy] = React.useState<null | "save" | "publish" | "unpublish" | "preview" | "delete">(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const [pasteText, setPasteText] = React.useState("");
  const [pasteError, setPasteError] = React.useState("");
  // The block editor reads `value` once, so a paste remounts it with the new body.
  const [seed, setSeed] = React.useState({ n: 0, body: initial.body });
  // Desktop shows the settings panel by default; on small screens it is an overlay opened on demand.
  const [panel, setPanel] = React.useState(true);
  const [mobilePanel, setMobilePanel] = React.useState(false);
  const [tab, setTab] = React.useState<PanelTab>("seo");
  const togglePanel = () => (window.matchMedia("(min-width: 1024px)").matches ? setPanel((p) => !p) : setMobilePanel((p) => !p));
  const dirty = JSON.stringify(doc) !== saved;
  const isNew = !doc._id;
  const slugLocked = !!doc.published;
  const blog = doc.kind === "blog";
  const checklist = publishChecklist(doc);
  const publishReady = checklist.every((c) => c.ok);

  React.useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof ContentDoc>(key: K, value: ContentDoc[K]) => setDoc((d) => ({ ...d, [key]: value }));
  const setTitle = (title: string) => setDoc((d) => ({ ...d, title, ...(slugTouched ? {} : { slug: slugify(title) }) }));
  const setSlug = (value: string) => {
    setSlugTouched(true);
    set("slug", value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").slice(0, 140));
  };
  const onBody = React.useCallback((body: ContentDoc["body"]) => setDoc((d) => ({ ...d, body })), []);

  const payload = () => {
    const { slug, title, description, keywords, ogImage, date, updated, body } = doc;
    return { slug, title, description, keywords: keywords.map((k) => k.trim()).filter(Boolean), ogImage: ogImage || "", date, updated: updated || "", body, kind: doc.kind };
  };

  /** Says what's missing and jumps to it, before anything is sent. */
  const ready = (): boolean => {
    const problem = saveProblem(doc);
    if (problem) {
      toast.error(problem.message);
      if (problem.field) {
        setPanel(true);
        setMobilePanel(true);
        setTab("seo");
        setTimeout(() => {
          const input = document.getElementById(problem.field!);
          input?.scrollIntoView({ block: "center", behavior: "smooth" });
          input?.focus({ preventScroll: true });
        }, 0);
      }
      return false;
    }
    const page = document.querySelector(".fd-page");
    const missing = page?.querySelector<HTMLElement>("[data-missing]");
    if (missing) {
      page?.classList.add("fd-show-missing");
      toast.error("Fill in the highlighted field, or remove its row or block.");
      missing.scrollIntoView({ block: "center", behavior: "smooth" });
      missing.focus({ preventScroll: true });
      return false;
    }
    page?.classList.remove("fd-show-missing");
    return true;
  };

  /** Saves if needed; returns the stored doc, or null when it was refused. */
  const save = async (): Promise<ContentDoc | null> => {
    if (!dirty && !isNew) return doc;
    if (!ready()) return null;
    try {
      const stored = isNew
        ? await api.post<ContentDoc>("/api/smol/content", payload())
        : await api.post<ContentDoc>(`/api/smol/content/${doc._id}`, payload());
      const next = { ...doc, ...stored, body: doc.body };
      setDoc(next);
      setSaved(JSON.stringify(next));
      if (isNew) router.replace(`/smol/content/${stored._id}`);
      return next;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
      return null;
    }
  };

  const run = async (action: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(action);
    try {
      await fn();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  const onSave = () => run("save", async () => { if (await save()) toast.success("Saved"); });

  const onPublish = () => run("publish", async () => {
    const stored = await save();
    if (!stored?._id) return;
    const live = await api.post<ContentDoc>(`/api/smol/content/${stored._id}/publish`, {});
    const next = { ...stored, ...live, body: stored.body, proposal: live.proposal }; // The server drops a published proposal; a spread alone would keep the stale one.
    setDoc(next);
    setSaved(JSON.stringify(next));
    toast.success(stored.published ? "Update is live" : "Published. It is live now");
  });

  const onUnpublish = () => run("unpublish", async () => {
    const off = await api.post<ContentDoc>(`/api/smol/content/${doc._id}/unpublish`, {});
    const next = { ...doc, ...off, body: doc.body, proposal: off.proposal };
    setDoc(next);
    setSaved(JSON.stringify(next));
    toast.success("Unpublished. The URL now 404s");
  });

  const onPreview = () => {
    if ((dirty || isNew) && !ready()) return;
    // Opened before the await so the popup blocker treats it as a click.
    const win = window.open("about:blank", "_blank");
    void run("preview", async () => {
      const stored = await save();
      if (!stored?._id) return void win?.close();
      const { url } = await api.post<{ url: string }>(`/api/smol/content/${stored._id}/preview`, {});
      if (win) win.location.href = url;
      else window.open(url, "_blank");
    });
  };

  const onCopyPrompt = () =>
    void navigator.clipboard.writeText(aiPrompt(doc)).then(
      () => toast.success("Prompt copied. Paste it into the AI and add the changes you want at the end."),
      () => toast.error("Could not copy. Allow clipboard access and try again."),
    );

  const onApplyPaste = () => {
    const parsed = parseAiOutput(pasteText, doc.kind);
    if ("error" in parsed) return setPasteError(parsed.error);
    // A never-published page takes the pasted URL, else follows the title like typing does; a live URL never changes.
    const { slug, ...fields } = parsed.value;
    setDoc((d) => ({ ...d, ...fields, ...(d.published ? {} : slug ? { slug } : slugTouched ? {} : { slug: slugify(fields.title) }) }));
    if (slug && !doc.published) setSlugTouched(true);
    setSeed((s) => ({ n: s.n + 1, body: parsed.value.body }));
    setPasteOpen(false);
    setPasteText("");
    toast.success("Pasted. Check it, then preview and publish. Nothing is saved yet.");
  };

  const onDelete = () => run("delete", async () => {
    await api.post(`/api/smol/content/${doc._id}/delete`, {});
    toast.success("Deleted");
    router.push(`/smol/content?kind=${doc.kind}`);
  });

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!busy) onSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const url = `${SITE}${livePath(doc)}`;
  const saveState = busy === "save" ? "Saving…" : dirty || isNew ? "Unsaved changes · Ctrl+S" : doc.updatedAt ? `Saved ${formatDistanceToNow(new Date(doc.updatedAt), { addSuffix: true })}` : "";

  const postHeader = blog ? (
    <div className="mb-6">
      <p className="text-sm text-[#9a9aa0]">
        {fmtDate(doc.date)}
        {doc.updated && doc.updated !== doc.date ? ` · Updated ${fmtDate(doc.updated)}` : ""}
      </p>
      <textarea
        id="c-title"
        rows={1}
        value={doc.title}
        onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        placeholder="Post title"
        className="fd-field mt-2 block w-full resize-none overflow-hidden bg-transparent text-[44px] font-semibold leading-[1.05] tracking-tight text-[#0a0a0a] outline-none [field-sizing:content]"
      />
    </div>
  ) : null;

  return (
    <div className="flex h-[calc(100dvh-var(--fd-header-h,56px))] min-h-[560px] flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <Button asChild variant="ghost" size="icon-sm" aria-label="Back to list">
          <Link href={`/smol/content?kind=${doc.kind}`}><ArrowLeft /></Link>
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-[13px]">
          <Link href={`/smol/content?kind=${doc.kind}`} className="shrink-0 text-muted-foreground hover:text-foreground max-sm:hidden">{KIND_LABEL[doc.kind]}</Link>
          <span className="text-muted-foreground max-sm:hidden">/</span>
          <span className="truncate font-medium">{doc.title || "Untitled"}</span>
          <span className="ml-1 shrink-0">{isNew ? <Badge>New</Badge> : <StatusBadge doc={doc} />}</span>
          <span className="ml-2 hidden truncate text-[12px] text-muted-foreground md:inline">{saveState}</span>
        </div>
        {doc.published && doc._id ? (
          <Button asChild variant="ghost" size="sm">
            <Link href={`/smol/content/${doc._id}/performance`}><BarChart3 /> <span className="max-sm:hidden">Performance</span></Link>
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" onClick={onPreview} loading={busy === "preview"} disabled={!!busy}>
          <Eye /> <span className="max-sm:hidden">Preview</span>
        </Button>
        <Button
          size="sm"
          onClick={onPublish}
          loading={busy === "publish"}
          disabled={!!busy || (!!doc.published && !doc.hasUnpublishedChanges && !dirty)}
          title={publishReady ? undefined : "Open the panel to see what's missing"}
        >
          <Send /> <span className="max-sm:hidden">{doc.published ? "Publish changes" : "Publish"}</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More"><MoreHorizontal /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onSelect={onSave} disabled={!!busy || (!dirty && !isNew)}>Save draft</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onCopyPrompt}><ClipboardCopy /> Copy as AI prompt</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => { setPasteError(""); setPasteOpen(true); }} disabled={!!busy}><ClipboardPaste /> Paste from AI</DropdownMenuItem>
            <DropdownMenuSeparator />
            {doc.published ? (
              <>
                <DropdownMenuItem asChild><a href={url} target="_blank" rel="noreferrer"><ExternalLink /> View live page</a></DropdownMenuItem>
                <DropdownMenuItem onSelect={onUnpublish} disabled={!!busy}><Undo2 /> Unpublish</DropdownMenuItem>
              </>
            ) : null}
            {!isNew && role === "superadmin" ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onSelect={() => setConfirmDelete(true)} disabled={!!busy}><Trash2 /> Delete</DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant={panel ? "secondary" : "ghost"} size="icon-sm" aria-label="Page settings" aria-pressed={panel} onClick={togglePanel}>
          <PanelRight />
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="fd-scroll-thin min-w-0 flex-1 overflow-y-auto bg-surface-sunken px-3 py-6 sm:px-6">
          {doc.proposal ? (
            <p className="mx-auto mb-3 flex max-w-[860px] gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-[12px]">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span>
                <b>SEO optimiser suggestion</b> ({doc.proposal.rule === "revert" ? "go back to the previous version" : doc.proposal.editClass === "meta" ? "title and description" : "content"}): {doc.proposal.reason} Preview it, then publish, or edit it first.
              </span>
            </p>
          ) : null}
          <BlockEditor key={seed.n} kind={doc.kind} value={seed.body} onChange={onBody} header={postHeader} />
          <p className="mx-auto mt-3 max-w-[860px] text-center text-[12px] text-muted-foreground">
            Press <kbd className="rounded border border-border px-1 font-mono">/</kbd> for blocks · drag <span className="font-mono">⋮⋮</span> to reorder · select text to format
          </p>
        </main>

        {panel || mobilePanel ? (
          <ContentPanel
            doc={doc}
            set={set}
            setTitle={setTitle}
            setSlug={setSlug}
            slugLocked={slugLocked}
            tab={tab}
            setTab={setTab}
            className={cn("max-lg:fixed max-lg:right-0 max-lg:bottom-0 max-lg:top-28 max-lg:z-40 max-lg:shadow-2xl", !mobilePanel && "max-lg:hidden", !panel && "lg:hidden")}
          />
        ) : null}
      </div>

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Paste from AI</DialogTitle>
            <DialogDescription>Paste the AI&apos;s whole reply. It replaces the title, description, keywords and body here. Nothing is saved until you save or publish.</DialogDescription>
          </DialogHeader>
          <Textarea
            value={pasteText}
            onChange={(e) => { setPasteText(e.target.value); setPasteError(""); }}
            placeholder={'```json\n{ "title": "…", "description": "…", "body": { … } }\n```'}
            className="h-72 font-mono text-[12px]"
            aria-invalid={!!pasteError}
            autoFocus
          />
          {pasteError ? <p className="text-[13px] text-destructive">{pasteError}</p> : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPasteOpen(false)}>Cancel</Button>
            <Button onClick={onApplyPaste} disabled={!pasteText.trim()}>Replace page</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={(open) => !open && busy !== "delete" && setConfirmDelete(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{doc.title || doc.slug}”?</DialogTitle>
            <DialogDescription>
              {doc.published ? `It is live: ${livePath(doc)} will 404 and lose its search ranking. ` : ""}This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={busy === "delete"}>Cancel</Button>
            <Button variant="destructive" onClick={onDelete} loading={busy === "delete"}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
