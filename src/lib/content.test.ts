import { test } from "node:test";
import assert from "node:assert/strict";
import { aiPrompt, contentAccess, emptyDoc, parseAiOutput, publishChecklist, saveProblem, section, sectionsFor, type ContentDoc } from "./content";

const id = "6b11dc116b4b2816ce57e2e6";

test("content proxy: both roles edit and publish, only superadmin deletes", () => {
  for (const role of ["superadmin", "marketing"]) {
    for (const action of ["", "/publish", "/unpublish", "/preview"]) assert.deepEqual(contentAccess(`content/${id}${action}`, "POST", role), { action: action.slice(1) });
    assert.deepEqual(contentAccess("content", "POST", role), { action: "" });
    assert.deepEqual(contentAccess("content", "GET", role), { action: "" });
  }
  assert.deepEqual(contentAccess(`content/${id}/delete`, "POST", "superadmin"), { action: "delete" });
  assert.equal((contentAccess(`content/${id}/delete`, "POST", "marketing") as { status: number }).status, 403);
});

test("content proxy: nothing outside the content API is reachable", () => {
  for (const path of ["stores/" + id + "/action", "content/../stores", `content/${id}/publish/x`, "content/notanid", `content/${id}/feature`, "otp-limit/clear"]) {
    assert.equal((contentAccess(path, "POST", "superadmin") as { status: number }).status, 404, path);
  }
  assert.equal((contentAccess(`content/${id}/publish`, "GET", "superadmin") as { status: number }).status, 404, "actions are POST only");
});

test("save is refused client-side with the field to fix, before any request", () => {
  const blog = emptyDoc("blog");
  assert.equal(saveProblem(blog)?.field, "c-title");
  assert.equal(saveProblem({ ...blog, title: "T" })?.field, "c-slug");
  assert.equal(saveProblem({ ...blog, title: "T", slug: "bad-" })?.field, "c-slug");
  assert.equal(saveProblem({ ...blog, title: "T", slug: "ok" })?.field, "c-desc");
  assert.equal(saveProblem({ ...blog, title: "T", slug: "ok", description: "d" }), null);
});

test("new pages start as block docs, and the publish checklist mirrors the backend bar", () => {
  const landing = emptyDoc("landing");
  assert.deepEqual((landing.body.content as { attrs: { kind: string } }[]).map((b) => b.attrs.kind), ["hero", "faq", "closing"]);
  assert.deepEqual(sectionsFor("blog"), ["faq"], "posts only get the FAQ section");
  const ok = (d: ContentDoc) => publishChecklist(d).every((i) => i.ok);
  const description = "A meta description comfortably over thirty characters.";
  assert.equal(ok({ ...landing, description }), false, "the starter FAQ block is empty");
  const faq = section("faq", { items: [{ q: "Q?", a: "A." }] });
  assert.equal(ok({ ...landing, description, body: { type: "doc", content: [section("hero"), faq] } }), true);
  assert.equal(ok({ ...landing, description, body: { type: "doc", content: [faq] } }), false, "a landing page needs a hero");
  const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
  const three = section("faq", { items: [1, 2, 3].map((n) => ({ q: `Q${n}`, a: "A" })) });
  const blog = { ...emptyDoc("blog"), description };
  assert.equal(ok({ ...blog, body: { type: "doc", content: [p("x"), three] } }), false, "a post needs a callout");
  assert.equal(ok({ ...blog, body: { type: "doc", content: [p("x"), { type: "blockquote", content: [p("answer")] }, three] } }), true);
});

test("AI round trip: the copied prompt pastes back, and bad replies are refused", () => {
  const doc = { ...emptyDoc("blog"), title: "How to sell", description: "A description." };
  const reply = `Sure!\n${aiPrompt(doc).split("The page:\n")[1]!.split("Changes I want")[0]}`;
  const back = parseAiOutput(reply, "blog");
  assert.ok("value" in back);
  assert.deepEqual(back.value.body, doc.body);
  assert.equal(back.value.title, "How to sell");
  assert.equal(back.value.slug, undefined, "the copied prompt carries no URL");
  const withSlug = (slug: string) => JSON.stringify({ slug, title: "T", description: "D", body: { type: "doc", content: [] } });
  assert.equal((parseAiOutput(withSlug("dukaan-alternative"), "landing") as { value: { slug?: string } }).value.slug, "dukaan-alternative");
  assert.equal((parseAiOutput(withSlug("Bad Slug!"), "landing") as { value: { slug?: string } }).value.slug, undefined, "a bad URL is ignored, not applied");
  assert.match((parseAiOutput("no json here", "blog") as { error: string }).error, /JSON/);
  const withHero = JSON.stringify({ title: "T", description: "D", body: { type: "doc", content: [section("hero")] } });
  assert.match((parseAiOutput(withHero, "blog") as { error: string }).error, /"hero" section/);
  assert.ok("value" in parseAiOutput(withHero, "landing"));
  const odd = JSON.stringify({ title: "T", description: "D", body: { type: "doc", content: [{ type: "image" }] } });
  assert.match((parseAiOutput(odd, "blog") as { error: string }).error, /"image" blocks/);
  const struck = JSON.stringify({ title: "T", description: "D", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "strike" }] }] }] } });
  assert.match((parseAiOutput(struck, "blog") as { error: string }).error, /"strike" text style/);
});
