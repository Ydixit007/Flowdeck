import { test } from "node:test";
import assert from "node:assert/strict";
import { MARKETING_STORE_FIELDS, SMOL_COLLECTIONS, bucketKeys, bucketOf, canReadCollection, chartInterval, flagReasons, flagState, groupSmallSigns, mediaRefs, periodRange, shiftDate, telHref, toPlain, todayIST, visibleCollection, type SmolCollectionName } from "./smol-config";

test("bucketKeys covers every day, Monday-week and month in range", () => {
  assert.deepEqual(bucketKeys("2026-09-29", "2026-10-01", "day"), ["2026-09-29", "2026-09-30", "2026-10-01"]);
  assert.deepEqual(bucketKeys("2026-09-30", "2026-10-08", "week"), ["2026-09-28", "2026-10-05"]);
  assert.deepEqual(bucketKeys("2026-08-15", "2026-10-01", "month"), ["2026-08", "2026-09", "2026-10"]);
});

test("bucketOf agrees with bucketKeys", () => {
  assert.equal(bucketOf("2026-10-01", "week"), "2026-09-28");
  assert.equal(bucketOf("2026-09-28", "week"), "2026-09-28");
  assert.equal(bucketOf("2026-10-04", "week"), "2026-09-28");
  assert.equal(bucketOf("2026-10-01", "month"), "2026-10");
  assert.ok(bucketKeys("2026-09-01", "2026-10-31", "week").includes(bucketOf("2026-10-15", "week")));
});

test("chartInterval auto-picks by span and caps daily", () => {
  assert.equal(chartInterval(30, "auto"), "day");
  assert.equal(chartInterval(90, "auto"), "week");
  assert.equal(chartInterval(365, "auto"), "month");
  assert.equal(chartInterval(500, "day"), "week");
  assert.equal(chartInterval(500, "month"), "month");
});

test("shiftDate crosses month and year boundaries", () => {
  assert.equal(shiftDate("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftDate("2026-01-15", 0, -1), "2025-12-15");
});

test("periodRange presets are inclusive and end today", () => {
  const today = todayIST();
  assert.deepEqual(periodRange("today"), { from: today, to: today });
  assert.equal(bucketKeys(periodRange("30d").from!, today, "day").length, 30);
  assert.deepEqual(periodRange("all"), {});
  assert.deepEqual(periodRange("custom", { from: "2026-01-01" }), { from: "2026-01-01" });
});

test("mediaRefs finds R2 URLs, bare proof keys and Firebase URLs anywhere in a doc", () => {
  const refs = mediaRefs({
    logoUrl: "https://api.smolbusiness.in/api/upload/img/products/1700-abc.webp",
    images: ["https://api.smolbusiness.in/api/upload/img/ig-imports/1-ff.jpg?v=2", "https://cdninstagram.com/x.jpg"],
    paymentInfo: { proofUrl: "payment-proofs/17-aa.png" },
    sections: [{ html: '<img src="https://firebasestorage.googleapis.com/v0/b/smol.app/o/ig-imports%2F9-z.jpg?alt=media&token=t">' }],
    note: "products/not-a-key because it has spaces",
    createdAt: new Date(),
  });
  assert.deepEqual([...refs.keys()].sort(), [
    "fb:smol.app/ig-imports/9-z.jpg",
    "r2:ig-imports/1-ff.jpg",
    "r2:payment-proofs/17-aa.png",
    "r2:products/1700-abc.webp",
  ]);
});

test("groupSmallSigns: linked stores share a row, a flagged one is named, other signs stay", () => {
  const link = (id: string, ...same: string[]) => ({ code: "shared_identity", detail: "", links: [{ id, name: id.toUpperCase(), same }] });
  const groups = groupSmallSigns([
    { storeId: "a", storeName: "A", signals: [link("b", "UPI ID")] },
    { storeId: "x", storeName: "X", signals: [{ code: "brand_name", detail: "Has a brand" }] },
    { storeId: "b", storeName: "B", signals: [link("a", "UPI ID"), link("c", "email"), { code: "brand_name", detail: "Has a brand" }] },
    { storeId: "c", storeName: "C", signals: [link("b", "email"), link("flagged", "email")] },
  ]);
  assert.deepEqual(groups.map((g) => [g.stores.map((s) => s.storeId).join(""), g.why]), [
    ["abc", ["Same UPI ID, email", "B: Has a brand", "Same email as FLAGGED"]],
    ["x", ["Has a brand"]],
  ]);
});

test("flagState: a pause always shows, marked genuine hides only an earlier verdict and never lost-money signs", () => {
  const [before, marked, after] = ["2026-12-01", "2026-12-02", "2026-12-03"];
  assert.equal(flagState(true, null, marked), "paused");
  assert.equal(flagState(undefined, null), null);
  assert.equal(flagState(undefined, { level: "clear" }), null);
  assert.equal(flagState(undefined, { level: "high" }), "high");
  assert.equal(flagState(undefined, { level: "medium", codes: ["brand_name"], reviewedAt: before }, marked), null);
  assert.equal(flagState(undefined, { level: "medium", codes: ["brand_name"], reviewedAt: after }, marked), "medium");
  assert.equal(flagState(undefined, { level: "high", codes: ["cancelled_after_payment"], reviewedAt: before }, marked), "high");
});

test("flagReasons falls back to the hold's own signs only while it is pending", () => {
  assert.deepEqual(flagReasons({ reasons: ["Same UPI ID"], hold: { pending: true, codes: ["banned_link"] } }), ["Same UPI ID"]);
  assert.deepEqual(flagReasons({ reasons: [], hold: { pending: true, codes: ["banned_link"] } }), ["banned link"]);
  assert.deepEqual(flagReasons({ reasons: [], hold: { pending: false, codes: ["banned_link"] } }), []);
  assert.deepEqual(flagReasons({ reasons: ["Same UPI ID"], hold: { pending: true, by: "a@b.in", reason: "Unclear" } }), ["Unclear", "Same UPI ID"], "an admin's own reason comes first");
});

test("telHref adds the country code only to bare 10-digit numbers", () => {
  assert.equal(telHref("9876543210"), "tel:+919876543210");
  assert.equal(telHref("09876543210"), "tel:+919876543210");
  assert.equal(telHref("+91 98765 43210"), "tel:+919876543210");
  assert.equal(telHref("5551234567", "+1"), "tel:+15551234567");
});

test("marketing reads only the sellers list, and only contact fields of it", () => {
  for (const name of Object.keys(SMOL_COLLECTIONS) as SmolCollectionName[]) {
    assert.equal(canReadCollection("marketing", name), name === "stores", name);
    assert.equal(canReadCollection("superadmin", name), true, name);
  }
  const stores = visibleCollection("stores", "marketing");
  for (const key of [...stores.search, ...stores.filters.map((f) => f.key), ...stores.columns.map((c) => c.key)]) {
    assert.ok(MARKETING_STORE_FIELDS.has(key), `${key} leaks to marketing`);
  }
  assert.ok(!stores.columns.some((c) => c.key === "credits.balance"));
  assert.deepEqual(visibleCollection("stores", "superadmin"), SMOL_COLLECTIONS.stores);
});

test("the OTP list reads the field the backend saves", () => {
  assert.ok(SMOL_COLLECTIONS.otps.columns.some((column) => column.key === "phoneNumber"));
  assert.deepEqual(SMOL_COLLECTIONS.otps.search, ["phoneNumber"]);
});

test("toPlain keeps theme colours and still masks secrets", () => {
  const doc = { tokens: { primaryColor: "#000", token: "s" }, share: { token: "s" } };
  for (const name of ["themes", "storelayoutrevisions"]) {
    assert.deepEqual(toPlain(doc, name), { tokens: { primaryColor: "#000", token: "••••" }, share: { token: "••••" } });
  }
  assert.equal((toPlain(doc, "coupons") as Record<string, unknown>).tokens, "••••");
  assert.deepEqual(toPlain({ otpCode: "1234", code: "1234" }, "otps"), { otpCode: "••••", code: "••••" });
});
