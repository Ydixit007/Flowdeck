"use client";

import * as React from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SECTIONS, type Json, type SectionKind } from "@/lib/content";

// Inline editors for page-section blocks, styled like the website band they become (web ComparePage.tsx). Every field edits in place.

type Path = (string | number)[];
type Any = any;

const getIn = (o: Any, p: Path): Any => p.reduce((a, k) => a?.[k], o);
const setIn = (o: Any, path: Path, v: unknown): Any => {
  const [k, ...rest] = path as [string | number, ...Path];
  const copy = Array.isArray(o) ? [...o] : { ...o };
  copy[k] = rest.length ? setIn(o?.[k] ?? (typeof rest[0] === "number" ? [] : {}), rest, v) : v;
  return copy;
};

/** Text that looks like the page: an auto-sized textarea; Enter never adds a newline. A required empty field is marked for saveProblem. */
function F({ v, at, ph, className, optional }: { v: Ctx; at: Path; ph: string; className?: string; optional?: boolean }) {
  const value = String(getIn(v.data, at) ?? "");
  return (
    <textarea
      rows={1}
      value={value}
      placeholder={ph}
      data-missing={!optional && !value.trim() ? "" : undefined}
      onChange={(e) => v.set(at, e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      className={cn("fd-field block w-full resize-none overflow-hidden bg-transparent outline-none [field-sizing:content]", className)}
    />
  );
}

/** A list with a hover remove button per item and an add button after it. */
function Items({ v, at, blank, add, className, children }: { v: Ctx; at: Path; blank: () => unknown; add: string; className?: string; children: (i: number) => React.ReactNode }) {
  const list: unknown[] = getIn(v.data, at) ?? [];
  return (
    <>
      <div className={className}>
        {list.map((_, i) => (
          <div key={i} className="group/item relative">
            {children(i)}
            <button
              type="button"
              title="Remove"
              onClick={() => v.set(at, list.filter((__, j) => j !== i))}
              className="absolute -top-2 -right-2 hidden size-5 items-center justify-center rounded-full bg-white text-[#6b6b6b] shadow ring-1 ring-black/10 group-hover/item:flex hover:text-[#d4006b]"
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => v.set(at, [...list, blank()])} className="fd-add mt-3 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-[#86868b] hover:bg-black/5 hover:text-[#0a0a0a]">
        <Plus className="size-3.5" /> {add}
      </button>
    </>
  );
}

type Ctx = { data: Any; set: (at: Path, value: unknown) => void };

const H2 = "text-[26px] font-semibold leading-tight tracking-tight text-[#0a0a0a]";
const MUTED = "text-[15px] leading-relaxed text-[#6b6b6b]";

function Pill({ v, at, accent }: { v: Ctx; at: Path; accent?: boolean }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-6 py-3 text-sm font-medium text-white", accent ? "bg-[#d4006b]" : "bg-[#1d1d1f]")}>
      <F v={v} at={at} ph="Try out for free" optional className="w-auto min-w-24 text-center placeholder:text-white/50" />
      <span className="ml-2">→</span>
    </span>
  );
}

const TONES = ["none", "win", "warn"] as const;
const TONE_CLASS = { none: "", win: "font-semibold !text-[#0a7a45]", warn: "!text-[#8a5a00]" };

function ToneCell({ v, at, accent }: { v: Ctx; at: Path; accent?: boolean }) {
  const tone = (getIn(v.data, [...at, "tone"]) ?? "none") as (typeof TONES)[number];
  const next = TONES[(TONES.indexOf(tone) + 1) % TONES.length];
  return (
    <div className="flex items-start gap-1.5">
      <button
        type="button"
        title={`Tone: ${tone === "none" ? "neutral" : tone === "win" ? "our advantage (green)" : "caution (amber)"}. Click to change.`}
        onClick={() => v.set([...at, "tone"], next === "none" ? undefined : next)}
        className={cn("mt-1.5 size-2.5 shrink-0 rounded-full ring-1 ring-black/15", tone === "win" ? "bg-[#0a7a45]" : tone === "warn" ? "bg-[#e3a008]" : "bg-white")}
      />
      <F v={v} at={[...at, "text"]} ph="Cell" className={cn(accent ? "text-[#0a0a0a]" : "text-[#6b6b6b]", TONE_CLASS[tone])} />
    </div>
  );
}

const VIEWS: Record<SectionKind, (v: Ctx, ctx: { blog: boolean }) => React.ReactNode> = {
  hero: (v) => (
    <div className="rounded-2xl bg-[#fafafa] px-8 py-10" style={{ backgroundImage: "linear-gradient(rgba(212,0,107,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(212,0,107,0.03) 1px, transparent 1px)", backgroundSize: "48px 48px" }}>
      <F v={v} at={["eyebrow"]} ph="Eyebrow, e.g. Dukaan alternative" className="text-sm font-medium text-[#d4006b]" />
      <F v={v} at={["h1"]} ph="H1 with the target keyword" className="mt-2 text-[40px] font-semibold leading-[1.05] tracking-tight text-[#0a0a0a]" />
      <F v={v} at={["answer"]} ph="The direct answer, in one read" className="mt-5 text-lg leading-relaxed text-[#3a3a3a]" />
      <div className="mt-6"><Pill v={v} at={["ctaLabel"]} /></div>
      <p className="mt-2 text-xs text-[#9a9aa0]">No credit card needed · UPI ready · Cancel anytime</p>
      <Items v={v} at={["highlights"]} blank={() => ({ stat: "", label: "" })} add="Proof chip" className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(i) => (
          <div className="rounded-2xl bg-white/70 px-4 py-4 ring-1 ring-black/5">
            <F v={v} at={["highlights", i, "stat"]} ph="0%" className="text-2xl font-semibold tracking-tight text-[#d4006b]" />
            <F v={v} at={["highlights", i, "label"]} ph="What it means" className="mt-1 text-xs leading-snug text-[#6b6b6b]" />
          </div>
        )}
      </Items>
    </div>
  ),
  comparison: (v) => (
    <div>
      <F v={v} at={["heading"]} ph="Comparison heading" className={H2} />
      <F v={v} at={["intro"]} ph="Intro (optional)" optional className={cn("mt-3", MUTED)} />
      <div className="mt-6 overflow-hidden rounded-2xl ring-1 ring-black/8">
        <div className="grid grid-cols-3 gap-4 bg-[#fbfbfd] px-5 py-3 text-sm font-semibold">
          <span />
          <F v={v} at={["usLabel"]} ph="Us" className="text-[#d4006b]" />
          <F v={v} at={["themLabel"]} ph="Them" className="text-[#86868b]" />
        </div>
        <Items v={v} at={["rows"]} blank={() => ({ label: "", us: { text: "", tone: "win" }, them: { text: "" } })} add="Row" className="text-sm">
          {(i) => (
            <div className="grid grid-cols-3 gap-4 border-t border-black/6 px-5 py-3.5">
              <F v={v} at={["rows", i, "label"]} ph="Feature" className="font-medium text-[#0a0a0a]" />
              <ToneCell v={v} at={["rows", i, "us"]} accent />
              <ToneCell v={v} at={["rows", i, "them"]} />
            </div>
          )}
        </Items>
      </div>
    </div>
  ),
  cost: (v) => (
    <div className="rounded-2xl bg-[#fbfbfd] p-6">
      <F v={v} at={["heading"]} ph="Cost example heading" className={H2} />
      <F v={v} at={["intro"]} ph="The scenario, e.g. a seller doing ₹2 lakh a month" className={cn("mt-3", MUTED)} />
      <div className="mt-6 overflow-hidden rounded-2xl bg-white ring-1 ring-black/8">
        <div className="grid grid-cols-3 gap-4 bg-[#fbfbfd] px-5 py-3 text-xs font-semibold uppercase tracking-wide">
          <span className="text-[#86868b]">Cost</span>
          <F v={v} at={["usLabel"]} ph="Us" className="text-[#d4006b] uppercase" />
          <F v={v} at={["themLabel"]} ph="Them" className="text-[#86868b] uppercase" />
        </div>
        <Items v={v} at={["rows"]} blank={() => ({ label: "", us: "", them: "" })} add="Row (the last row is the total)" className="text-sm [&>*:last-child>div]:border-t-2 [&>*:last-child>div]:font-semibold">
          {(i) => (
            <div className="grid grid-cols-3 gap-4 border-t border-black/6 px-5 py-3.5">
              <F v={v} at={["rows", i, "label"]} ph="Line item" className="text-[#0a0a0a]" />
              <F v={v} at={["rows", i, "us"]} ph="₹0" className="text-[#0a7a45]" />
              <F v={v} at={["rows", i, "them"]} ph="₹6,000" className="text-[#6b6b6b]" />
            </div>
          )}
        </Items>
      </div>
      <F v={v} at={["footnote"]} ph="Footnote (optional)" optional className="mt-3 text-xs leading-relaxed text-[#9a9aa0]" />
    </div>
  ),
  fit: (v) => (
    <div>
      <F v={v} at={["heading"]} ph="Which one fits you?" className={H2} />
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {(["us", "them"] as const).map((side) => (
          <div key={side} className="rounded-2xl bg-[#fce7f1] p-6">
            <F v={v} at={[side, "title"]} ph={side === "us" ? "Choose us if…" : "Choose them if…"} className="text-lg font-semibold text-[#0a0a0a]" />
            <Items v={v} at={[side, "points"]} blank={() => ""} add="Point" className="mt-3 flex flex-col gap-2">
              {(i) => (
                <div className="flex gap-3 text-sm leading-relaxed text-[#3a3a3a]">
                  <span className="mt-0.5 text-[#d4006b]">✓</span>
                  <F v={v} at={[side, "points", i]} ph="A reason" />
                </div>
              )}
            </Items>
          </div>
        ))}
      </div>
    </div>
  ),
  checklist: (v) => (
    <div>
      <F v={v} at={["heading"]} ph="Checklist heading" className={H2} />
      <F v={v} at={["intro"]} ph="Intro (optional)" optional className={cn("mt-3", MUTED)} />
      <Items v={v} at={["items"]} blank={() => ({ title: "", body: "" })} add="Item" className="mt-6 flex flex-col gap-3">
        {(i) => (
          <div className="rounded-2xl bg-[#fbfbfd] p-5 ring-1 ring-black/5">
            <F v={v} at={["items", i, "title"]} ph="What to check" className="text-base font-semibold text-[#0a0a0a]" />
            <F v={v} at={["items", i, "body"]} ph="What it means" className="mt-1.5 text-sm leading-relaxed text-[#6b6b6b]" />
          </div>
        )}
      </Items>
    </div>
  ),
  benefits: (v) => (
    <div className="rounded-2xl bg-[#fbfbfd] p-6">
      <F v={v} at={["heading"]} ph="Heading (optional)" optional className={H2} />
      <F v={v} at={["intro"]} ph="Intro (optional, shown with a heading)" optional className={cn("mt-3", MUTED)} />
      <Items v={v} at={["items"]} blank={() => ({ emoji: "✨", title: "", body: "" })} add="Card" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(i) => (
          <div className="h-full rounded-2xl bg-white p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
            <div className="flex size-11 items-center justify-center rounded-xl bg-[#fde8f3] text-xl">
              <F v={v} at={["items", i, "emoji"]} ph="✨" className="w-8 text-center" />
            </div>
            <F v={v} at={["items", i, "title"]} ph="Benefit" className="mt-3 text-lg font-semibold text-[#0a0a0a]" />
            <F v={v} at={["items", i, "body"]} ph="Why it matters" className="mt-1.5 text-sm leading-relaxed text-[#6b6b6b]" />
          </div>
        )}
      </Items>
    </div>
  ),
  ctaBand: (v) => (
    <div className="flex flex-col gap-5 rounded-3xl bg-[#1d1d1f] px-7 py-8 text-white md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1">
        <F v={v} at={["heading"]} ph="Band heading" className="text-2xl font-semibold leading-tight tracking-tight placeholder:text-white/40" />
        <F v={v} at={["body"]} ph="One line of reassurance" className="mt-2 text-sm leading-relaxed text-white/70 placeholder:text-white/30" />
      </div>
      <Pill v={v} at={["label"]} accent />
    </div>
  ),
  steps: (v) => (
    <div>
      <F v={v} at={["heading"]} ph="How it works" className={H2} />
      <Items v={v} at={["items"]} blank={() => ({ title: "", body: "" })} add="Step" className="mt-6 flex flex-col gap-5">
        {(i) => (
          <div className="flex gap-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#d4006b] text-sm font-bold text-white">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <F v={v} at={["items", i, "title"]} ph="Step" className="text-lg font-semibold text-[#0a0a0a]" />
              <F v={v} at={["items", i, "body"]} ph="What happens" className="mt-1 text-sm leading-relaxed text-[#6b6b6b]" />
            </div>
          </div>
        )}
      </Items>
    </div>
  ),
  objections: (v) => (
    <div className="rounded-2xl bg-[#fbfbfd] p-6">
      <F v={v} at={["heading"]} ph="Objections heading" className={H2} />
      <F v={v} at={["intro"]} ph="Intro (optional)" optional className={cn("mt-3", MUTED)} />
      <Items v={v} at={["items"]} blank={() => ({ q: "", a: "" })} add="Objection" className="mt-6 grid gap-3 md:grid-cols-2">
        {(i) => (
          <div className="h-full rounded-2xl bg-white p-5 ring-1 ring-black/5">
            <F v={v} at={["items", i, "q"]} ph="The doubt" className="text-base font-semibold text-[#0a0a0a]" />
            <F v={v} at={["items", i, "a"]} ph="The honest answer" className="mt-1.5 text-sm leading-relaxed text-[#6b6b6b]" />
          </div>
        )}
      </Items>
    </div>
  ),
  faq: (v, { blog }) => (
    <div className={blog ? "border-t border-black/8 pt-8" : "rounded-2xl bg-[#fbfbfd] p-6"}>
      <F v={v} at={["heading"]} ph={blog ? "Frequently asked questions" : "Questions, answered"} optional className={blog ? "text-2xl font-semibold tracking-tight text-[#0a0a0a] placeholder:text-[#0a0a0a]" : cn(H2, "placeholder:text-[#0a0a0a]")} />
      <Items v={v} at={["items"]} blank={() => ({ q: "", a: "" })} add="Question" className="mt-4 divide-y divide-black/8">
        {(i) => (
          <div className="py-4">
            <F v={v} at={["items", i, "q"]} ph="Question?" className="text-lg font-semibold text-[#0a0a0a]" />
            <F v={v} at={["items", i, "a"]} ph="A direct answer" className="mt-1.5 text-base leading-relaxed text-[#6b6b6b]" />
          </div>
        )}
      </Items>
    </div>
  ),
  closing: (v) => (
    <div className="flex flex-col items-center rounded-[32px] bg-[#fce7f1] px-6 py-12 text-center">
      <F v={v} at={["heading"]} ph="Closing heading" className="text-center text-3xl font-semibold leading-tight tracking-tight text-[#0a0a0a]" />
      <F v={v} at={["body"]} ph="One line" className="mx-auto mt-3 max-w-md text-center text-base text-[#6b6b6b]" />
      <div className="mt-6"><Pill v={v} at={["label"]} /></div>
    </div>
  ),
  related: (v) => (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-2 text-sm">
      <span className="pt-0.5 text-[#9a9aa0]">Related:</span>
      <Items v={v} at={["links"]} blank={() => ({ href: "", label: "" })} add="Link" className="flex flex-wrap gap-x-6 gap-y-3">
        {(i) => (
          <div className="min-w-40">
            <F v={v} at={["links", i, "label"]} ph="Link text" className="font-medium text-[#d4006b] underline underline-offset-4" />
            <F v={v} at={["links", i, "href"]} ph="/upi-store-india" className="mt-0.5 font-mono text-[11px] text-[#86868b]" />
          </div>
        )}
      </Items>
    </div>
  ),
};

/** The node view for a `section` block. */
export function SectionView({ node, updateAttributes, selected, extension }: NodeViewProps) {
  const kind = node.attrs.kind as SectionKind;
  const data = node.attrs.data as Json;
  const view = VIEWS[kind];
  const v: Ctx = { data, set: (at, value) => updateAttributes({ data: setIn(data, at, value) }) };
  const blog = extension.options.pageKind === "blog";
  return (
    <NodeViewWrapper data-section={kind} className={cn("fd-block group/block relative my-6 rounded-[20px] p-1.5 ring-1 ring-transparent transition-shadow hover:ring-black/10", selected && "fd-selected")}>
      <span contentEditable={false} className="pointer-events-none absolute -top-2.5 left-4 z-10 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#86868b] opacity-0 ring-1 ring-black/10 transition-opacity group-hover/block:opacity-100">
        {SECTIONS[kind]?.label ?? kind}
      </span>
      <div contentEditable={false}>{view ? view(v, { blog }) : <p className="p-4 text-sm text-[#86868b]">Unknown block “{kind}”</p>}</div>
    </NodeViewWrapper>
  );
}
