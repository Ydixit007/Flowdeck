"use client";

import * as React from "react";
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  ReactRenderer,
  useEditor,
  useEditorState,
  type Editor,
  type NodeViewProps,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Extension, Node, type Range } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { TableKit } from "@tiptap/extension-table";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import {
  ArrowDown,
  ArrowUp,
  Bold,
  ChevronRight,
  Columns3,
  Copy,
  GripVertical,
  Heading2,
  Heading3,
  HelpCircle,
  Italic,
  LayoutTemplate,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Megaphone,
  Minus,
  MousePointerClick,
  Plus,
  Rows3,
  Sheet,
  Sparkles,
  Table2,
  Trash2,
  Type,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SECTIONS,
  section,
  sectionsFor,
  type ContentKind,
  type Json,
  type SectionKind,
} from "@/lib/content";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { SectionView } from "./section-views";

// The Notion-style block editor for smolbusiness.in posts and landing pages: rich text plus page-section blocks, all in one document.
// The node set matches the backend sanitizer (MARKETING_NODES); the website renders it server-side to plain HTML.

/** Same rule as the backend's isBlogLinkHref: an http(s) URL or a site path. */
const isHref = (href: string) =>
  href.length <= 2048 &&
  (/^https?:\/\/[^\s"'<>]+$/i.test(href) ||
    /^\/(?!\/)[A-Za-z0-9\-._~/%]*(\?[A-Za-z0-9\-._~%=&]*)?$/.test(href));

function CtaView({ node, updateAttributes, selected }: NodeViewProps) {
  const label = String(node.attrs.label ?? "");
  return (
    <NodeViewWrapper className="my-8">
      <span
        contentEditable={false}
        className={cn(
          "inline-flex items-center rounded-full bg-[#1d1d1f] px-7 py-3.5 text-sm font-medium text-white",
          selected && "ring-2 ring-[#d4006b]/50 ring-offset-2",
        )}
      >
        <input
          value={label}
          maxLength={60}
          size={Math.max(label.length, 10)}
          placeholder="Try out for free"
          onChange={(e) => updateAttributes({ label: e.target.value })}
          className="bg-transparent text-center outline-none placeholder:text-white/50"
          aria-label="Button label"
        />
      </span>
      <span contentEditable={false} className="ml-3 text-[12px] text-[#9a9aa0]">
        Signup button → /seller/login
      </span>
    </NodeViewWrapper>
  );
}

/** A signup button; the website links it to /seller/login. */
const Cta = Node.create({
  name: "cta",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes: () => ({ label: { default: "Try out for free" } }),
  parseHTML: () => [
    {
      tag: "div[data-cta]",
      getAttrs: (el) => ({
        label: (el as HTMLElement).textContent || "Try out for free",
      }),
    },
  ],
  renderHTML: ({ node }) => [
    "div",
    { "data-cta": "" },
    node.attrs.label as string,
  ],
  addNodeView: () => ReactNodeViewRenderer(CtaView),
});

/** A page-section block (hero, comparison, FAQ…); its data round-trips through copy and paste as JSON. */
const Section = Node.create<{ pageKind: ContentKind }>({
  name: "section",
  group: "block",
  atom: true,
  selectable: true,
  addOptions: () => ({ pageKind: "blog" }),
  addAttributes: () => ({ kind: { default: "faq" }, data: { default: {} } }),
  parseHTML: () => [
    {
      tag: "div[data-section]",
      getAttrs: (el) => {
        try {
          return {
            kind: (el as HTMLElement).dataset.section,
            data: JSON.parse((el as HTMLElement).dataset.json ?? "{}"),
          };
        } catch {
          return false;
        }
      },
    },
  ],
  renderHTML: ({ node }) => [
    "div",
    {
      "data-section": node.attrs.kind,
      "data-json": JSON.stringify(node.attrs.data),
    },
  ],
  addNodeView: () => ReactNodeViewRenderer(SectionView),
});

// ── Slash menu ──

type Item = {
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  group: "Text" | "Page sections";
  run: (editor: Editor, range: Range) => void;
};

const SECTION_ICON: Record<SectionKind, LucideIcon> = {
  hero: Sparkles,
  comparison: Table2,
  cost: Sheet,
  fit: Columns3,
  checklist: ListChecks,
  benefits: LayoutTemplate,
  ctaBand: MousePointerClick,
  steps: ListOrdered,
  objections: HelpCircle,
  faq: HelpCircle,
  closing: Megaphone,
  related: Link2,
};

/** Replaces the empty paragraph the slash was typed in, or goes after the current block. */
function insertBlock(editor: Editor, range: Range, node: Json) {
  editor.chain().focus().deleteRange(range).run();
  const { $from } = editor.state.selection;
  const empty =
    $from.depth === 1 &&
    $from.parent.type.name === "paragraph" &&
    $from.parent.content.size === 0;
  const at = empty ? $from.before(1) : $from.after(1);
  editor
    .chain()
    .insertContentAt(empty ? { from: at, to: $from.after(1) } : at, node)
    .run();
  // Put the caret in the new block's first field, like Notion does.
  setTimeout(
    () =>
      (editor.view.nodeDOM(at) as HTMLElement | null)
        ?.querySelector<HTMLElement>("textarea, input")
        ?.focus(),
    30,
  );
}

function slashItems(kind: ContentKind): Item[] {
  const text = (
    key: string,
    label: string,
    hint: string,
    icon: LucideIcon,
    fn: (e: Editor, r: Range) => void,
  ): Item => ({ key, label, hint, icon, group: "Text", run: fn });
  return [
    text("text", "Text", "A plain paragraph", Type, (e, r) =>
      e.chain().focus().deleteRange(r).setParagraph().run(),
    ),
    text("h2", "Heading 2", "Section heading", Heading2, (e, r) =>
      e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run(),
    ),
    text("h3", "Heading 3", "Sub-heading", Heading3, (e, r) =>
      e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run(),
    ),
    text("ul", "Bulleted list", "A simple list", List, (e, r) =>
      e.chain().focus().deleteRange(r).toggleBulletList().run(),
    ),
    text("ol", "Numbered list", "Ordered steps", ListOrdered, (e, r) =>
      e.chain().focus().deleteRange(r).toggleOrderedList().run(),
    ),
    text(
      "callout",
      "Callout",
      "The direct answer, highlighted",
      Megaphone,
      (e, r) =>
        e
          .chain()
          .focus()
          .deleteRange(r)
          .setParagraph()
          .wrapIn("blockquote")
          .run(),
    ),
    text("table", "Table", "Rows and columns", Sheet, (e, r) =>
      e
        .chain()
        .focus()
        .deleteRange(r)
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
    ),
    text("divider", "Divider", "A horizontal rule", Minus, (e, r) =>
      insertBlock(e, r, { type: "horizontalRule" }),
    ),
    text(
      "cta",
      "Signup button",
      "“Try out for free” → signup",
      MousePointerClick,
      (e, r) =>
        insertBlock(e, r, {
          type: "cta",
          attrs: { label: "Try out for free" },
        }),
    ),
    ...sectionsFor(kind).map((k): Item => ({
      key: k,
      label: SECTIONS[k].label,
      hint: SECTIONS[k].hint,
      icon: SECTION_ICON[k],
      group: "Page sections",
      run: (e, r) => insertBlock(e, r, section(k)),
    })),
  ];
}

type MenuHandle = { onKeyDown: (e: KeyboardEvent) => boolean };

const SlashMenu = React.forwardRef<MenuHandle, SuggestionProps<Item>>(
  function SlashMenu({ items, command, clientRect }, ref) {
    const [active, setActive] = React.useState(0);
    const list = React.useRef<HTMLDivElement>(null);
    const [shown, setShown] = React.useState(items);
    if (shown !== items) {
      setShown(items);
      setActive(0);
    }
    React.useEffect(() => {
      list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
    }, [active]);
    React.useImperativeHandle(ref, () => ({
      onKeyDown: (e) => {
        if (!items.length) return false;
        if (e.key === "ArrowDown")
          return (setActive((a) => (a + 1) % items.length), true);
        if (e.key === "ArrowUp")
          return (
            setActive((a) => (a - 1 + items.length) % items.length),
            true
          );
        if (e.key === "Enter" || e.key === "Tab")
          return (command(items[active]), true);
        return false;
      },
    }));
    const rect = clientRect?.();
    if (!rect) return null;
    const below = rect.bottom + 340 < window.innerHeight;
    const style = {
      left: Math.min(rect.left, window.innerWidth - 300),
      ...(below
        ? { top: rect.bottom + 6 }
        : { bottom: window.innerHeight - rect.top + 6 }),
    };
    return (
      <div
        ref={list}
        style={style}
        className="fd-scroll-thin fixed z-50 max-h-80 w-72 overflow-y-auto rounded-xl border border-border bg-surface-raised p-1 text-foreground shadow-xl"
      >
        {items.length === 0 ? (
          <p className="px-3 py-2 text-[13px] text-muted-foreground">
            No matching blocks
          </p>
        ) : null}
        {items.map((item, i) => (
          <React.Fragment key={item.key}>
            {items[i - 1]?.group !== item.group ? (
              <p className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">
                {item.group}
              </p>
            ) : null}
            <button
              type="button"
              data-i={i}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => command(item)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left",
                i === active && "bg-muted",
              )}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground [&_svg]:size-4">
                <item.icon />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">
                  {item.label}
                </span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {item.hint}
                </span>
              </span>
            </button>
          </React.Fragment>
        ))}
      </div>
    );
  },
);

const Slash = Extension.create<{ pageKind: ContentKind }>({
  name: "slash",
  addOptions: () => ({ pageKind: "blog" }),
  addProseMirrorPlugins() {
    const all = slashItems(this.options.pageKind);
    return [
      Suggestion<Item>({
        editor: this.editor,
        char: "/",
        // Sections live at the top level only, so the menu opens in top-level paragraphs.
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          return $from.depth === 1 && $from.parent.type.name === "paragraph";
        },
        items: ({ query }) => {
          const q = query.toLowerCase();
          return all.filter(
            (i) =>
              !q ||
              i.label.toLowerCase().includes(q) ||
              i.key.includes(q) ||
              i.hint.toLowerCase().includes(q),
          );
        },
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let menu: ReactRenderer<MenuHandle, SuggestionProps<Item>> | null =
            null;
          const close = () => {
            menu?.element.remove();
            menu?.destroy();
            menu = null;
          };
          return {
            onStart: (props) => {
              menu = new ReactRenderer(SlashMenu, {
                props,
                editor: props.editor,
              });
              document.body.appendChild(menu.element);
            },
            onUpdate: (props) => menu?.updateProps(props),
            onKeyDown: ({ event }) => {
              if (event.key === "Escape") return (close(), true);
              return menu?.ref?.onKeyDown(event) ?? false;
            },
            onExit: close,
          };
        },
      }),
    ];
  },
});

// ── Block gutter: + to add below, ⋮⋮ to drag or open the block menu ──

function Gutter({
  editor,
  container,
}: {
  editor: Editor;
  container: React.RefObject<HTMLDivElement | null>;
}) {
  const [hover, setHover] = React.useState<{ pos: number; top: number } | null>(
    null,
  );
  const [menu, setMenu] = React.useState(false);
  const menuOpen = React.useRef(false);
  const dragFrom = React.useRef<number | null>(null);
  const [dropTop, setDropTop] = React.useState<number | null>(null);
  React.useEffect(() => {
    menuOpen.current = menu;
  }, [menu]);

  React.useEffect(() => {
    const el = container.current;
    if (!el) return;
    const onMove = (e: MouseEvent) => {
      if (
        menuOpen.current ||
        (e.target as HTMLElement).closest("[data-gutter]")
      )
        return;
      const { view } = editor;
      const box = view.dom.getBoundingClientRect();
      const hit = view.posAtCoords({
        left: box.left + box.width / 2,
        top: Math.min(Math.max(e.clientY, box.top + 1), box.bottom - 1),
      });
      if (!hit) return;
      const doc = view.state.doc;
      const idx = doc
        .resolve(
          Math.min(hit.inside >= 0 ? hit.inside : hit.pos, doc.content.size),
        )
        .index(0);
      if (idx >= doc.childCount) return;
      let pos = 0;
      for (let i = 0; i < idx; i++) pos += doc.child(i).nodeSize;
      const dom = view.nodeDOM(pos) as HTMLElement | null;
      if (!dom?.getBoundingClientRect) return;
      const isSection = doc.child(idx).type.name === "section";
      setHover({
        pos,
        top:
          dom.getBoundingClientRect().top -
          el.getBoundingClientRect().top +
          (isSection ? 10 : 2),
      });
    };
    const onLeave = () => !menuOpen.current && setHover(null);

    // Block drags are ours, not ProseMirror's: drop between top-level blocks only, at the nearest gap.
    const slot = (y: number) => {
      const { doc } = editor.state;
      let pos = 0;
      for (let i = 0; i < doc.childCount; i++) {
        const r = (
          editor.view.nodeDOM(pos) as HTMLElement | null
        )?.getBoundingClientRect();
        if (r && y < r.top + r.height / 2)
          return { index: i, top: r.top - el.getBoundingClientRect().top - 6 };
        pos += doc.child(i).nodeSize;
      }
      const last = (
        editor.view.dom.lastElementChild as HTMLElement | null
      )?.getBoundingClientRect();
      return {
        index: doc.childCount,
        top: (last?.bottom ?? 0) - el.getBoundingClientRect().top + 4,
      };
    };
    const onOver = (e: DragEvent) => {
      if (dragFrom.current === null) return;
      e.preventDefault();
      e.stopPropagation();
      setDropTop(slot(e.clientY).top);
    };
    const onDrop = (e: DragEvent) => {
      const from = dragFrom.current;
      if (from === null) return;
      e.preventDefault();
      e.stopPropagation();
      dragFrom.current = null;
      setDropTop(null);
      const { state } = editor;
      const node = state.doc.nodeAt(from);
      const fromIdx = state.doc.resolve(from).index(0);
      const { index } = slot(e.clientY);
      if (!node || index === fromIdx || index === fromIdx + 1) return;
      const tr = state.tr.delete(from, from + node.nodeSize);
      const target = index > fromIdx ? index - 1 : index;
      let at = 0;
      for (let i = 0; i < target; i++) at += tr.doc.child(i).nodeSize;
      editor.view.dispatch(
        tr
          .insert(at, node)
          .setSelection(NodeSelection.create(tr.doc, at))
          .scrollIntoView(),
      );
    };
    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    el.addEventListener("dragover", onOver, true);
    el.addEventListener("drop", onDrop, true);
    return () => {
      el.removeEventListener("mousemove", onMove);
      el.removeEventListener("mouseleave", onLeave);
      el.removeEventListener("dragover", onOver, true);
      el.removeEventListener("drop", onDrop, true);
    };
  }, [editor, container]);

  const line =
    dropTop === null ? null : (
      <div
        style={{ top: dropTop }}
        className="pointer-events-none absolute inset-x-12 z-20 h-0.5 rounded-full bg-[#d4006b]"
      />
    );
  if (!hover) return line;
  const { state, view } = editor;
  const node = state.doc.nodeAt(hover.pos);
  if (!node) return null;
  const idx = state.doc.resolve(hover.pos).index(0);
  const done = (tr: typeof state.tr) => {
    view.dispatch(tr.scrollIntoView());
    setMenu(false);
    setHover(null);
    view.focus();
  };

  const add = () => {
    const end = hover.pos + node.nodeSize;
    if (node.type.name === "paragraph" && node.content.size === 0)
      editor
        .chain()
        .focus(hover.pos + 1)
        .insertContent("/")
        .run();
    else
      editor
        .chain()
        .insertContentAt(end, {
          type: "paragraph",
          content: [{ type: "text", text: "/" }],
        })
        .focus(end + 2)
        .run();
  };

  const onDragStart = (e: React.DragEvent) => {
    const dom = view.nodeDOM(hover.pos) as HTMLElement | null;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", "");
    if (dom) e.dataTransfer.setDragImage(dom, 0, 0);
    dragFrom.current = hover.pos;
  };

  const turnInto =
    node.type.name === "paragraph" || node.type.name === "heading";
  const setType = (type: "paragraph" | 2 | 3) => {
    const chain = editor.chain().focus(hover.pos + 1);
    (type === "paragraph"
      ? chain.setParagraph()
      : chain.setHeading({ level: type })
    ).run();
    setMenu(false);
  };

  return (
    <>
      {line}
      <div
        data-gutter=""
        style={{ top: hover.top }}
        className="absolute left-2 z-20 flex items-center text-[#b0b0b6]"
      >
        <button
          type="button"
          title="Add a block below"
          onClick={add}
          className="flex size-6 items-center justify-center rounded hover:bg-black/5 hover:text-[#3a3a3a]"
        >
          <Plus className="size-4" />
        </button>
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <div className="relative">
            <DropdownMenuTrigger asChild>
              <span className="pointer-events-none absolute inset-0" />
            </DropdownMenuTrigger>
            <button
              type="button"
              draggable
              title="Drag to move · click for options"
              onDragStart={onDragStart}
              onDragEnd={() => {
                dragFrom.current = null;
                setDropTop(null);
              }}
              onClick={() => setMenu(true)}
              className="flex h-6 w-5 cursor-grab items-center justify-center rounded hover:bg-black/5 hover:text-[#3a3a3a] active:cursor-grabbing"
            >
              <GripVertical className="size-4" />
            </button>
          </div>
          <DropdownMenuContent align="start" side="left" className="w-48">
            {turnInto ? (
              <>
                <DropdownMenuItem onSelect={() => setType("paragraph")}>
                  <Type /> Text
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setType(2)}>
                  <Heading2 /> Heading 2
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setType(3)}>
                  <Heading3 /> Heading 3
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            ) : null}
            <DropdownMenuItem
              disabled={idx === 0}
              onSelect={() => {
                const prev = state.doc.child(idx - 1);
                done(
                  state.tr
                    .delete(hover.pos, hover.pos + node.nodeSize)
                    .insert(hover.pos - prev.nodeSize, node),
                );
              }}
            >
              <ArrowUp /> Move up
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={idx >= state.doc.childCount - 1}
              onSelect={() => {
                const next = state.doc.child(idx + 1);
                done(
                  state.tr
                    .delete(hover.pos, hover.pos + node.nodeSize)
                    .insert(hover.pos + next.nodeSize, node),
                );
              }}
            >
              <ArrowDown /> Move down
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                done(state.tr.insert(hover.pos + node.nodeSize, node))
              }
            >
              <Copy /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive"
              onSelect={() =>
                done(state.tr.delete(hover.pos, hover.pos + node.nodeSize))
              }
            >
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}

// ── Floating toolbars ──

function Btn({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-md px-1.5 text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-3.5",
        active && "bg-muted text-foreground",
      )}
    >
      {children}
    </button>
  );
}

const BAR =
  "flex items-center gap-0.5 rounded-lg border border-border bg-surface-raised p-0.5 text-foreground shadow-lg";

function FormatBar({ editor }: { editor: Editor }) {
  const [link, setLink] = React.useState<string | null>(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      link: e.isActive("link"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      callout: e.isActive("blockquote"),
    }),
  });
  const applyLink = () => {
    const href = (link ?? "").trim();
    if (!href) editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else if (isHref(href))
      editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    else return;
    setLink(null);
  };
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="format"
      shouldShow={({ editor: e, state }) =>
        state.selection instanceof TextSelection &&
        !state.selection.empty &&
        !e.isActive("table")
      }
      options={{ placement: "top", offset: 8 }}
      className={BAR}
    >
      {link !== null ? (
        <form
          className="flex items-center gap-1 px-1"
          onSubmit={(e) => {
            e.preventDefault();
            applyLink();
          }}
        >
          <input
            autoFocus
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Escape" && (setLink(null), editor.commands.focus())
            }
            placeholder="/upi-store-india or https://…"
            className={cn(
              "h-7 w-60 rounded-md bg-transparent px-1.5 text-[12px] outline-none",
              link.trim() && !isHref(link.trim()) && "text-destructive",
            )}
          />
          <Btn label="Apply link" onClick={applyLink}>
            <ChevronRight />
          </Btn>
        </form>
      ) : (
        <>
          <Btn
            label="Text"
            active={!s.h2 && !s.h3}
            onClick={() => editor.chain().focus().setParagraph().run()}
          >
            <Type />
          </Btn>
          <Btn
            label="Heading 2"
            active={s.h2}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            <Heading2 />
          </Btn>
          <Btn
            label="Heading 3"
            active={s.h3}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 3 }).run()
            }
          >
            <Heading3 />
          </Btn>
          <span className="mx-0.5 h-4 w-px bg-border" />
          <Btn
            label="Bold"
            active={s.bold}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold />
          </Btn>
          <Btn
            label="Italic"
            active={s.italic}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic />
          </Btn>
          <Btn
            label="Link"
            active={s.link}
            onClick={() =>
              setLink(
                (editor.getAttributes("link").href as string | undefined) ?? "",
              )
            }
          >
            <Link2 />
          </Btn>
          <span className="mx-0.5 h-4 w-px bg-border" />
          <Btn
            label="Callout"
            active={s.callout}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Megaphone />
          </Btn>
        </>
      )}
    </BubbleMenu>
  );
}

function TableBar({ editor }: { editor: Editor }) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="table"
      shouldShow={({ editor: e }) => e.isFocused && e.isActive("table")}
      options={{ placement: "top", offset: 8 }}
      className={BAR}
    >
      <Btn
        label="Add row below"
        onClick={() => editor.chain().focus().addRowAfter().run()}
      >
        <Rows3 /> Row
      </Btn>
      <Btn
        label="Add column right"
        onClick={() => editor.chain().focus().addColumnAfter().run()}
      >
        <Columns3 /> Column
      </Btn>
      <span className="mx-0.5 h-4 w-px bg-border" />
      <Btn
        label="Delete row"
        onClick={() => editor.chain().focus().deleteRow().run()}
      >
        <Rows3 className="text-destructive" />
      </Btn>
      <Btn
        label="Delete column"
        onClick={() => editor.chain().focus().deleteColumn().run()}
      >
        <Columns3 className="text-destructive" />
      </Btn>
      <Btn
        label="Delete table"
        onClick={() => editor.chain().focus().deleteTable().run()}
      >
        <Trash2 />
      </Btn>
    </BubbleMenu>
  );
}

/** The page body: emits the block document on every change. `header` renders above the first block (the post title). */
export function BlockEditor({
  kind,
  value,
  onChange,
  header,
}: {
  kind: ContentKind;
  value: Json;
  onChange: (next: Json) => void;
  header?: React.ReactNode;
}) {
  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  const container = React.useRef<HTMLDivElement>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        code: false,
        codeBlock: false,
        underline: false,
        strike: false,
        dropcursor: { color: "#d4006b", width: 2 },
        link: {
          openOnClick: false,
          autolink: false,
          HTMLAttributes: { rel: null, target: null },
          isAllowedUri: (url) => isHref(url),
        },
      }),
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === "heading"
            ? `Heading ${node.attrs.level}`
            : "Write, or press / for blocks",
      }),
      TableKit.configure({ table: { resizable: false } }),
      Cta,
      Section.configure({ pageKind: kind }),
      Slash.configure({ pageKind: kind }),
    ],
    content: value,
    editorProps: { attributes: { class: "fd-canvas outline-none" } },
    onUpdate: ({ editor: e }) => onChangeRef.current(e.getJSON() as Json),
  });

  return (
    <div
      ref={container}
      className={cn(
        "fd-page relative mx-auto w-full rounded-2xl bg-white py-8 pr-4 pl-12 sm:py-10 text-[#0a0a0a] shadow-sm ring-1 ring-black/5 sm:pr-12 sm:pl-16",
        kind === "blog" ? "max-w-[860px]" : "max-w-[1040px]",
      )}
    >
      {header}
      {editor ? (
        <>
          <EditorContent editor={editor} />
          <Gutter editor={editor} container={container} />
          <FormatBar editor={editor} />
          <TableBar editor={editor} />
        </>
      ) : (
        <div className="min-h-[50vh]" />
      )}
    </div>
  );
}
