"use client";

import * as React from "react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { Check, Copy, ExternalLink, Image as ImageIcon, Lock, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SECTIONS, livePath, publishChecklist, type ContentDoc, type SectionKind } from "@/lib/content";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";

// The editor's right panel: status and publish readiness on top, then SEO / Outline / Share tabs.

export function StatusBadge({ doc }: { doc: Pick<ContentDoc, "published" | "hasUnpublishedChanges"> }) {
  if (!doc.published) return <Badge>Draft</Badge>;
  return doc.hasUnpublishedChanges ? <Badge variant="warning">Unpublished changes</Badge> : <Badge variant="success">Live</Badge>;
}

export type PanelTab = "seo" | "outline" | "share";
const SITE = "https://smolbusiness.in";

/** A length bar: green inside the ideal range, amber outside it. */
function Meter({ value, ideal, max }: { value: number; ideal: [number, number]; max: number }) {
  const good = value >= ideal[0] && value <= ideal[1];
  return (
    <div className="flex items-center gap-2">
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all", value === 0 ? "" : good ? "bg-success" : "bg-warning")} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
      </div>
      <span className={cn("w-12 text-right text-[11px] tabular-nums", good || value === 0 ? "text-muted-foreground" : "text-warning")}>{value}/{max}</span>
    </div>
  );
}

function Field({ label, htmlFor, hint, children }: { label: React.ReactNode; htmlFor?: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="flex items-center gap-1 text-[12px] font-medium">{label}</Label>
      {children}
      {hint ? <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Keywords as chips: Enter or comma adds one, Backspace on an empty input removes the last. */
function KeywordInput({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const [draft, setDraft] = React.useState("");
  const words = value.filter(Boolean);
  const add = () => {
    const word = draft.trim().replace(/,$/, "");
    if (word && !words.includes(word)) onChange([...words, word]);
    setDraft("");
  };
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1 rounded-md border border-input bg-transparent p-1.5 focus-within:ring-2 focus-within:ring-ring/40">
      {words.map((w) => (
        <span key={w} className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[12px]">
          {w}
          <button type="button" aria-label={`Remove ${w}`} onClick={() => onChange(words.filter((x) => x !== w))} className="text-muted-foreground hover:text-foreground">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id="c-kw"
        value={draft}
        onChange={(e) => (e.target.value.endsWith(",") ? (setDraft(e.target.value), setTimeout(add)) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !draft && words.length) onChange(words.slice(0, -1));
        }}
        onBlur={add}
        placeholder={words.length ? "" : "Add a keyword, press Enter"}
        className="h-6 min-w-24 flex-1 bg-transparent px-1 text-[13px] outline-none"
      />
    </div>
  );
}

type Node = { type?: string; attrs?: { kind?: string; level?: number }; content?: Node[]; text?: string };
const textOf = (n: Node): string => (n.text ?? "") + (n.content ?? []).map(textOf).join(n.type === "paragraph" ? "" : " ");

/** Top-level outline entries, each pointing at its index among the canvas's top-level blocks. */
function outline(doc: ContentDoc) {
  const nodes = ((doc.body as Node).content ?? []) as Node[];
  const out: { label: string; sub?: boolean; index: number; section?: boolean }[] = [];
  nodes.forEach((n, index) => {
    if (n.type === "section") out.push({ label: SECTIONS[n.attrs?.kind as SectionKind]?.label ?? "Section", index, section: true });
    else if (n.type === "heading" && (n.attrs?.level === 2 || n.attrs?.level === 3)) out.push({ label: textOf(n).trim() || "Untitled heading", sub: n.attrs.level === 3, index });
    else if (doc.kind === "landing" && n.type !== "heading" && out.at(-1)?.label !== "Text") out.push({ label: "Text", index, sub: true });
  });
  return out;
}

const goTo = (index: number) => {
  const el = document.querySelector(".fd-canvas")?.children[index] as HTMLElement | undefined;
  el?.scrollIntoView({ block: "start", behavior: "smooth" });
};

export function ContentPanel({
  doc, set, setTitle, setSlug, slugLocked, tab, setTab, className,
}: {
  doc: ContentDoc;
  set: <K extends keyof ContentDoc>(key: K, value: ContentDoc[K]) => void;
  setTitle: (title: string) => void;
  setSlug: (slug: string) => void;
  slugLocked: boolean;
  tab: PanelTab;
  setTab: (tab: PanelTab) => void;
  className?: string;
}) {
  const blog = doc.kind === "blog";
  const checklist = publishChecklist(doc);
  const done = checklist.filter((c) => c.ok).length;
  const url = `${SITE}${livePath(doc)}`;
  const items = outline(doc);
  const faqs = ((doc.body as Node).content ?? []).reduce((n, b) => n + (b.type === "section" && b.attrs?.kind === "faq" ? (((b.attrs as { data?: { items?: unknown[] } }).data?.items ?? []).length) : 0), 0);
  const words = textOf(doc.body as Node).split(/\s+/).filter(Boolean).length;
  const socialTitle = blog && doc.title ? `${doc.title} | SmolBusiness` : doc.title;

  return (
    <aside className={cn("fd-scroll-thin flex w-full max-w-[340px] shrink-0 flex-col overflow-y-auto border-l border-border bg-surface", className)}>
      <div className="space-y-3 border-b border-border p-4">
        <div className="flex items-center justify-between gap-2">
          {doc._id ? <StatusBadge doc={doc} /> : <span className="text-[12px] font-medium">New {blog ? "post" : "page"}</span>}
          {doc.updatedAt ? (
            <span className="truncate text-[11px] text-muted-foreground" title={doc.updatedBy}>
              Saved {formatDistanceToNow(new Date(doc.updatedAt), { addSuffix: true })}
            </span>
          ) : null}
        </div>
        {doc.published ? (
          <div className="flex items-center gap-1 rounded-md bg-surface-sunken py-1 pr-1 pl-2">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">{url.replace("https://", "")}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Copy link" onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Link copied"))}><Copy /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Open live page" asChild><a href={url} target="_blank" rel="noreferrer"><ExternalLink /></a></Button>
          </div>
        ) : null}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium">{done === checklist.length ? "Ready to publish" : `${checklist.length - done} left before publishing`}</span>
            <span className="tabular-nums text-muted-foreground">{done}/{checklist.length}</span>
          </div>
          <div className="flex gap-1">
            {checklist.map((c) => <span key={c.label} className={cn("h-1 flex-1 rounded-full", c.ok ? "bg-success" : "bg-muted")} />)}
          </div>
          {done < checklist.length ? (
            <ul className="space-y-1 pt-0.5 text-[12px]">
              {checklist.filter((c) => !c.ok).map((c) => (
                <li key={c.label} className="flex items-center gap-2 text-muted-foreground">
                  <span className="size-1.5 shrink-0 rounded-full bg-warning" /> {c.label}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as PanelTab)} className="sticky top-0 z-10 border-b border-border bg-surface px-4 py-2">
        <TabsList className="w-full">
          <TabsTrigger value="seo" className="flex-1">SEO</TabsTrigger>
          <TabsTrigger value="outline" className="flex-1">Outline</TabsTrigger>
          <TabsTrigger value="share" className="flex-1">Share</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="space-y-5 p-4">
        {tab === "seo" ? (
          <>
            <div className="rounded-lg border border-border bg-background p-3">
              <p className="truncate text-[11px] text-muted-foreground">smolbusiness.in{livePath(doc).split("/").filter(Boolean).map((s) => ` › ${s}`).join("")}</p>
              <p className="mt-0.5 line-clamp-2 text-[15px] leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">{socialTitle || "Page title"}</p>
              <p className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">{doc.description || "Meta description: what a searcher reads under the title."}</p>
            </div>
            {blog ? (
              <Field label="Title length" hint="Edited on the page. Google shows about 60 characters.">
                <Meter value={doc.title.length} ideal={[30, 60]} max={60} />
              </Field>
            ) : (
              <Field label="SEO title" htmlFor="c-title" hint="The full <title>, brand included. The H1 lives in the Hero block.">
                <Input id="c-title" value={doc.title} onChange={(e) => setTitle(e.target.value)} className="text-[13px]" />
                <Meter value={doc.title.length} ideal={[30, 70]} max={70} />
              </Field>
            )}
            <Field
              label={<>URL {slugLocked ? <Lock className="size-3 text-muted-foreground" /> : null}</>}
              htmlFor="c-slug"
              hint={slugLocked ? "Locked while live, so ranked links keep working." : undefined}
            >
              <div className="flex items-center rounded-md border border-input bg-surface-sunken/50 pl-2 text-[12px] text-muted-foreground">
                <span className="shrink-0">{blog ? "/blog/" : "/"}</span>
                <input id="c-slug" value={doc.slug} disabled={slugLocked} onChange={(e) => setSlug(e.target.value)} className="h-8 min-w-0 flex-1 bg-transparent pr-2 font-mono text-foreground outline-none disabled:opacity-60" />
              </div>
            </Field>
            <Field label="Meta description" htmlFor="c-desc">
              <Textarea id="c-desc" value={doc.description} onChange={(e) => set("description", e.target.value)} className="min-h-24 text-[13px]" placeholder="One or two sentences that answer the search" />
              <Meter value={doc.description.length} ideal={[120, 160]} max={160} />
            </Field>
            <Field label="Keywords" htmlFor="c-kw">
              <KeywordInput value={doc.keywords} onChange={(k) => set("keywords", k)} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Published" htmlFor="c-date">
                <Input id="c-date" type="date" value={doc.date} onChange={(e) => set("date", e.target.value)} className="text-[13px]" />
              </Field>
              <Field label="Updated" htmlFor="c-upd">
                <Input id="c-upd" type="date" value={doc.updated ?? ""} onChange={(e) => set("updated", e.target.value || undefined)} className="text-[13px]" />
              </Field>
            </div>
          </>
        ) : null}

        {tab === "outline" ? (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { label: "Words", value: words.toLocaleString("en-IN") },
                { label: "Read", value: `${Math.max(1, Math.round(words / 220))} min` },
                { label: "FAQs", value: String(faqs) },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border border-border bg-background px-2 py-2">
                  <p className="text-[15px] font-semibold tabular-nums">{s.value}</p>
                  <p className="text-[11px] text-muted-foreground">{s.label}</p>
                </div>
              ))}
            </div>
            {items.length ? (
              <nav aria-label="Outline" className="-mx-1 space-y-0.5">
                {items.map((it) => (
                  <button
                    key={it.index}
                    type="button"
                    onClick={() => goTo(it.index)}
                    className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-muted", it.sub && "pl-5 text-muted-foreground", it.section && "font-medium")}
                  >
                    {it.section ? <span className="size-1.5 shrink-0 rounded-full bg-[#d4006b]" /> : null}
                    <span className="truncate">{it.label}</span>
                  </button>
                ))}
              </nav>
            ) : (
              <p className="text-[12px] text-muted-foreground">{blog ? "Add H2 and H3 headings to build an outline." : "Add blocks to build the page."}</p>
            )}
          </>
        ) : null}

        {tab === "share" ? (
          <>
            <div className="overflow-hidden rounded-lg border border-border bg-background">
              {doc.ogImage && /^https:\/\//.test(doc.ogImage) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={doc.ogImage} alt="" className="aspect-[1200/630] w-full object-cover" />
              ) : blog ? (
                <div className="flex aspect-[1200/630] flex-col justify-end bg-[#fce7f1] p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#d4006b]">SmolBusiness blog</p>
                  <p className="mt-1 line-clamp-3 text-[15px] font-semibold leading-tight text-[#0a0a0a]">{doc.title || "Post title"}</p>
                </div>
              ) : (
                <div className="flex aspect-[1200/630] items-center justify-center bg-surface-sunken text-muted-foreground"><ImageIcon className="size-6" /></div>
              )}
              <div className="border-t border-border p-3">
                <p className="text-[11px] uppercase text-muted-foreground">smolbusiness.in</p>
                <p className="mt-0.5 line-clamp-1 text-[13px] font-medium">{socialTitle || "Page title"}</p>
                <p className="mt-0.5 line-clamp-2 text-[12px] text-muted-foreground">{doc.description || "Meta description"}</p>
              </div>
            </div>
            <Field
              label="Social image URL"
              htmlFor="c-og"
              hint={doc.ogImage ? "1200×630 works everywhere." : blog ? "Empty: the branded title card above is generated." : "Empty: the site's default card is used."}
            >
              <div className="flex gap-1">
                <Input id="c-og" value={doc.ogImage ?? ""} onChange={(e) => set("ogImage", e.target.value || undefined)} className="text-[13px]" placeholder="https://… 1200×630" />
                {doc.ogImage ? <Button variant="ghost" size="icon" aria-label="Remove image" onClick={() => set("ogImage", undefined)}><X /></Button> : null}
              </div>
            </Field>
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Check className="size-3 text-success" /> Used for WhatsApp, Instagram DMs, LinkedIn and X previews.</p>
          </>
        ) : null}
      </div>
    </aside>
  );
}
