// smolbusiness.in blog posts and landing pages (SMOL-436): block documents (rich text + `section` blocks). Client-safe; the backend (services/marketing/content.ts, blocks.ts) is the authority on shape and limits.

export type ContentKind = "blog" | "landing";
export type Faq = { q: string; a: string };
export type Json = Record<string, unknown>;

export interface ContentDoc {
  _id?: string;
  kind: ContentKind;
  slug: string;
  title: string;
  description: string;
  keywords: string[];
  ogImage?: string;
  date: string;
  updated?: string;
  /** Read-only: the backend derives it from the FAQ blocks. */
  faqs: Faq[];
  body: Json;
  published?: boolean;
  hasUnpublishedChanges?: boolean;
  publishedAt?: string;
  updatedAt?: string;
  updatedBy?: string;
  /** SEO optimiser (backend services/marketing/optimise.ts): no bot edit before this date. */
  lockUntil?: string;
  lastEditClass?: "meta" | "body" | "rewrite";
  /** The optimiser's pending draft edit, cleared when published. */
  proposal?: { editClass: "meta" | "body" | "rewrite"; reason: string; rule: string; at: string };
}

export const KIND_LABEL: Record<ContentKind, string> = { blog: "Blog posts", landing: "Landing pages" };

export const livePath = (doc: Pick<ContentDoc, "kind" | "slug">) => (doc.kind === "blog" ? `/blog/${doc.slug}` : `/${doc.slug}`);

export const slugify = (value: string) =>
  value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 140);

export const today = () => new Date().toISOString().slice(0, 10);

// ── Page-section blocks: the same kinds and shapes as backend services/marketing/blocks.ts ──

export type SectionKind =
  | "hero" | "comparison" | "cost" | "fit" | "checklist" | "benefits" | "ctaBand" | "steps" | "objections" | "faq" | "closing" | "related";

const tb = () => ({ title: "", body: "" });
const qa = () => ({ q: "", a: "" });

/** Slash-menu entries for sections: label, one-line hint and a starter value (one empty row per list). */
export const SECTIONS: Record<SectionKind, { label: string; hint: string; blank: () => Json }> = {
  hero: { label: "Hero", hint: "H1, direct answer, signup button, proof chips", blank: () => ({ eyebrow: "", h1: "", answer: "", highlights: [] }) },
  comparison: { label: "Comparison table", hint: "Us vs them, row by row", blank: () => ({ heading: "", intro: "", usLabel: "SmolBusiness", themLabel: "", rows: [{ label: "", us: { text: "", tone: "win" }, them: { text: "" } }] }) },
  cost: { label: "Cost example", hint: "Worked cost maths; the last row is the total", blank: () => ({ heading: "", intro: "", usLabel: "SmolBusiness", themLabel: "", rows: [{ label: "", us: "", them: "" }], footnote: "" }) },
  fit: { label: "Which fits", hint: "Two columns: who each option suits", blank: () => ({ heading: "", us: { title: "", points: [""] }, them: { title: "", points: [""] } }) },
  checklist: { label: "Checklist", hint: "What to check and what it means", blank: () => ({ heading: "", intro: "", items: [tb()] }) },
  benefits: { label: "Benefit cards", hint: "Emoji cards in a grid", blank: () => ({ heading: "", intro: "", items: [{ emoji: "✨", title: "", body: "" }] }) },
  ctaBand: { label: "CTA band", hint: "Dark mid-page signup band", blank: () => ({ heading: "", body: "", label: "Try out for free" }) },
  steps: { label: "Steps", hint: "Numbered how-it-works", blank: () => ({ heading: "", items: [tb()] }) },
  objections: { label: "Objections", hint: "Purchase doubts, answered", blank: () => ({ heading: "", intro: "", items: [qa()] }) },
  faq: { label: "FAQ", hint: "Questions and answers; also the FAQPage schema", blank: () => ({ heading: "", items: [qa()] }) },
  closing: { label: "Closing CTA", hint: "Pink signup card at the end", blank: () => ({ heading: "Ready to keep what you earn?", body: "Free to start, live in minutes. Your store, your UPI, zero commission.", label: "" }) },
  related: { label: "Related links", hint: "Internal links that pass link equity", blank: () => ({ links: [{ href: "", label: "" }] }) },
};

/** Posts get only the FAQ section; full-width bands are for landing pages. */
export const sectionsFor = (kind: ContentKind) => (Object.keys(SECTIONS) as SectionKind[]).filter((k) => kind === "landing" || k === "faq");

export const section = (kind: SectionKind, data: Json = SECTIONS[kind].blank()) => ({ type: "section", attrs: { kind, data } });

export function emptyDoc(kind: ContentKind): ContentDoc {
  return {
    kind,
    slug: "",
    title: "",
    description: "",
    keywords: [],
    date: today(),
    faqs: [],
    body: {
      type: "doc",
      content: kind === "blog" ? [{ type: "paragraph" }, section("faq")] : [section("hero"), section("faq"), section("closing")],
    },
  };
}

type Node = { type?: string; attrs?: { kind?: string; data?: Json }; content?: Node[]; text?: string };
const blocks = (doc: ContentDoc) => (doc.body as Node).content ?? [];
const faqCount = (doc: ContentDoc) =>
  blocks(doc).reduce((n, b) => n + (b.type === "section" && b.attrs?.kind === "faq" ? ((b.attrs.data?.items as Faq[]) ?? []).filter((f) => f.q.trim() && f.a.trim()).length : 0), 0);
const has = (node: Node, type: string): boolean => node.type === type || !!node.content?.some((c) => has(c, type));
const hasText = (node: Node): boolean => (node.type === "text" && !!node.text?.trim()) || !!node.content?.some(hasText);

/** The backend's publish bar (services/marketing/content.ts publishProblem), as a checklist the editor shows live. */
export function publishChecklist(doc: ContentDoc): { label: string; ok: boolean }[] {
  const body = doc.body as Node;
  const faqs = faqCount(doc);
  const items = [{ label: "Meta description, 30+ characters", ok: doc.description.trim().length >= 30 }];
  if (doc.kind === "blog") {
    items.push({ label: "Some writing in the post", ok: hasText(body) });
    items.push({ label: "A callout with the direct answer", ok: has(body, "blockquote") });
    items.push({ label: `FAQ block with 3+ questions (${faqs})`, ok: faqs >= 3 });
  } else {
    items.push({ label: "A Hero block (holds the H1)", ok: blocks(doc).some((b) => b.type === "section" && b.attrs?.kind === "hero") });
    items.push({ label: `FAQ block with 1+ question (${faqs})`, ok: faqs >= 1 });
  }
  return items;
}

const CONTENT_PATH = /^content(?:\/[a-f\d]{24}(?:\/(publish|unpublish|preview|delete))?)?$/;

/** The backend admin call `path` may make for `role`, or why not. Both roles edit and publish; only superadmin deletes. */
export function contentAccess(path: string, method: "GET" | "POST", role: string): { action: string } | { status: 403 | 404; message: string } {
  const match = CONTENT_PATH.exec(path);
  if (!match || (method === "GET" && match[1])) return { status: 404, message: "Not supported" };
  if (match[1] === "delete" && role !== "superadmin") return { status: 403, message: "Only a superadmin can delete pages" };
  return { action: match[1] ?? "" };
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** What must be filled before the backend will even save it; `field` is the input id to focus. Empty block fields are found in the DOM (`[data-missing]`). */
export function saveProblem(doc: ContentDoc): { message: string; field?: string } | null {
  if (!doc.title.trim()) return { message: doc.kind === "blog" ? "Give the post a title first." : "Add an SEO title first.", field: "c-title" };
  if (!doc.slug) return { message: "Add a URL first.", field: "c-slug" };
  if (!SLUG_RE.test(doc.slug)) return { message: "The URL can only use lowercase letters, numbers and single hyphens, and can't start or end with a hyphen.", field: "c-slug" };
  if (!doc.description.trim()) return { message: "Add a meta description first.", field: "c-desc" };
  if (!doc.date) return { message: "Pick a publish date.", field: "c-date" };
  return null;
}

// ── AI round trip: copy a page as a prompt, paste the AI's JSON back (the backend still validates on save) ──

const NODE_TYPES = new Set(["doc", "paragraph", "heading", "text", "bulletList", "orderedList", "listItem", "blockquote", "hardBreak", "horizontalRule", "table", "tableRow", "tableHeader", "tableCell", "cta", "section"]);
const MARK_TYPES = new Set(["bold", "italic", "link"]);

/** The page and its rules as one prompt; the writer adds what to change at the end. */
export function aiPrompt(doc: ContentDoc): string {
  const page = { title: doc.title, description: doc.description, keywords: doc.keywords, body: doc.body };
  return `You are editing a ${doc.kind === "blog" ? "blog post" : "landing page"} on smolbusiness.in. SmolBusiness helps Instagram and WhatsApp sellers in India run their own online store.

Writing rules:
- Plain, basic English. Short sentences. Readers are small sellers, many in tier 2 and 3 towns, reading on phones.
- Never use the word "simple". No made-up numbers, quotes or competitor prices.
- Title: 50-60 characters. Description: 140-160 characters.${doc.kind === "blog" ? "\n- Keep the callout (blockquote) with the direct answer near the top, and the FAQ section with 3 or more questions." : ""}

Format rules:
- The page is JSON. "body" is a TipTap document. Use only these node types: ${[...NODE_TYPES].join(", ")}. Text marks: ${[...MARK_TYPES].join(", ")}. Headings use level 2, 3 or 4.
- "section" nodes keep their shape: {"type":"section","attrs":{"kind":"...","data":{...}}}. Allowed kinds here: ${sectionsFor(doc.kind).join(", ")}. Edit the text inside "data", keep its keys.
- Keep "cta" nodes as they are unless asked.
- Reply with ONLY the full updated JSON in one \`\`\`json code block, same keys as below. No notes before or after.

The page:
\`\`\`json
${JSON.stringify(page, null, 2)}
\`\`\`

Changes I want:
`;
}

// Anything the editor schema rejects makes TipTap load an empty page, so it is refused here instead.
const badNode = (node: unknown, sections: string[]): string | null => {
  const n = node as (Node & { marks?: { type?: string }[] }) | null;
  if (!n || typeof n !== "object" || typeof n.type !== "string") return "a block with no type";
  if (!NODE_TYPES.has(n.type)) return `"${n.type}" blocks`;
  if (n.type === "section" && !sections.includes(String(n.attrs?.kind))) return `a "${n.attrs?.kind}" section`;
  if (n.type === "section" && (typeof n.attrs?.data !== "object" || n.attrs.data === null || Array.isArray(n.attrs.data))) return "a section with no data";
  if (n.type === "text" && (typeof n.text !== "string" || !n.text)) return "an empty text piece";
  const mark = (Array.isArray(n.marks) ? n.marks : []).find((m) => !MARK_TYPES.has(String(m?.type)));
  if (mark) return `"${mark?.type}" text style`;
  for (const child of Array.isArray(n.content) ? n.content : []) {
    const bad = badNode(child, sections);
    if (bad) return bad;
  }
  return null;
};

/** The AI's reply as page fields, or a plain error. Takes the ```json block if there is one, else the outermost braces. */
export function parseAiOutput(text: string, kind: ContentKind): { value: Pick<ContentDoc, "title" | "description" | "keywords" | "body"> & { slug?: string } } | { error: string } {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  const raw = fenced ?? text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  let page: { slug?: unknown; title?: unknown; description?: unknown; keywords?: unknown; body?: Node };
  try {
    page = JSON.parse(raw);
  } catch {
    return { error: "This isn't the JSON the AI should send back. Ask it to reply with only the JSON code block." };
  }
  if (typeof page?.title !== "string" || !page.title.trim()) return { error: "The pasted page has no title." };
  if (typeof page.description !== "string" || !page.description.trim()) return { error: "The pasted page has no description." };
  if (page.body?.type !== "doc" || !Array.isArray(page.body.content)) return { error: "The pasted page has no body." };
  const bad = badNode(page.body, sectionsFor(kind));
  if (bad) return { error: `The pasted page has ${bad}, which this editor can't show. Ask the AI to follow the format rules.` };
  const keywords = Array.isArray(page.keywords) ? page.keywords.filter((k): k is string => typeof k === "string") : [];
  const slug = typeof page.slug === "string" && SLUG_RE.test(page.slug) ? page.slug : undefined;
  return { value: { title: page.title.trim(), description: page.description.trim(), keywords, body: page.body as Json, ...(slug ? { slug } : {}) } };
}
