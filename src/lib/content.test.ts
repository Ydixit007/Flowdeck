import { test } from "node:test";
import assert from "node:assert/strict";
import { contentAccess, emptyDoc, publishChecklist, saveProblem, section, sectionsFor, type ContentDoc } from "./content";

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
