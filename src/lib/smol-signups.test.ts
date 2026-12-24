import assert from "node:assert/strict";
import { test } from "node:test";
import { groupSignups } from "./smol-signups";

const rows = [
  { signupSource: { channel: "search", landingPage: "/blog/a" }, paid: true },
  { signupSource: { channel: "search", landingPage: "/" }, paid: false },
  { signupSource: { channel: "instagram", landingPage: "/", utmCampaign: "reel" }, paid: false },
  { signupSource: { channel: "direct" }, paid: false },
  { paid: true },
];

test("groups signups and paid sellers by channel, page and campaign", () => {
  assert.deepEqual(groupSignups(rows, "channel"), [
    { label: "Search", signups: 2, paid: 1 },
    { label: "Not tracked", signups: 1, paid: 1 },
    { label: "Direct / unknown", signups: 1, paid: 0 },
    { label: "Instagram", signups: 1, paid: 0 },
  ]);
  assert.deepEqual(groupSignups(rows, "page").find((r) => r.label === "/blog/a"), { label: "/blog/a", signups: 1, paid: 1 });
  assert.deepEqual(groupSignups(rows, "campaign").find((r) => r.label === "reel"), { label: "reel", signups: 1, paid: 0 });
  for (const group of ["channel", "page", "campaign"] as const) assert.equal(groupSignups(rows, group).reduce((sum, r) => sum + r.signups, 0), rows.length);
});
