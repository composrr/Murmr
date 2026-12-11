// Run: node --test supabase/functions/murmr-feedback/index.test.mjs  (node 23.6+ strips TS types)
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkReport, issueTitle, issueBody, issueLabels, defang, userToken, LIMITS, REPO } from "./index.ts";

const good = { kind: "bug", message: "Hotkey stops after sleep", install_id: "0f6c2a1e-7b1d-4c4e-9f00-1234567890ab", app_version: "0.1.80", os: "Windows 11" };

test("accepts a normal report", () => {
  const c = checkReport(good);
  assert.equal(c.ok, true);
  assert.equal(c.report.email, null);
  assert.equal(c.report.diagnostics, null);
});
test("honeypot is swallowed", () => assert.equal(checkReport({ ...good, website: "x" }).ok, "honeypot"));
test("rejects bad kind, empty message, bad install id", () => {
  assert.equal(checkReport({ ...good, kind: "rant" }).error, "bad_kind");
  assert.equal(checkReport({ ...good, message: "   " }).error, "empty_message");
  assert.equal(checkReport({ ...good, install_id: "short" }).error, "bad_install_id");
  assert.equal(checkReport({ ...good, install_id: "a;drop table" }).error, "bad_install_id");
  assert.equal(checkReport(null).error, "bad_body");
  assert.equal(checkReport([1]).error, "bad_body");
});
test("size caps", () => {
  assert.equal(checkReport({ ...good, message: "x".repeat(LIMITS.message + 1) }).status, 413);
  assert.equal(checkReport({ ...good, diagnostics: { perf_log_tail: "x".repeat(LIMITS.diagnosticsBytes) } }).status, 413);
});
test("email optional but checked", () => {
  assert.equal(checkReport({ ...good, email: "" }).report.email, null);
  assert.equal(checkReport({ ...good, email: "a@b.co" }).report.email, "a@b.co");
  assert.equal(checkReport({ ...good, email: "nope" }).error, "bad_email");
});
test("labels", () => {
  assert.deepEqual(issueLabels("bug"), ["feedback", "bug"]);
  assert.deepEqual(issueLabels("idea"), ["feedback", "idea"]);
  assert.deepEqual(issueLabels("other"), ["feedback"]);
});
test("title is short, tagged and defanged", () => {
  assert.equal(issueTitle({ kind: "idea", message: "\n\nAdd dark mode" }), "[Idea] Add dark mode");
  const t = issueTitle({ kind: "bug", message: "x".repeat(200) });
  assert.ok(t.length <= 76 && t.endsWith("…"));
  assert.ok(!issueTitle({ kind: "other", message: "hi @jon" }).includes("@jon"));
});
test("issues go to the private repo", () => assert.equal(REPO, "composrr/murmr-feedback"));
test("body shows reply email (private repo), defangs mentions and fences, keeps log in details", () => {
  const r = checkReport({ ...good, email: "secret@x.com", message: "ping @octocat ~~~ break", diagnostics: { gpu: "RTX 4090", perf_log_tail: "12:00 load 300ms" } }).report;
  const b = issueBody(r, "abc-id");
  assert.ok(b.includes("| Reply email | `secret@x.com` |"), b);
  assert.ok(!b.includes("@octocat"));
  assert.equal(b.split("~~~").length - 1, 4); // only our two fences
  assert.ok(b.includes("<details>") && b.includes("RTX 4090") && b.includes("abc-id"));
  const noDiag = issueBody(checkReport(good).report, "id2");
  assert.ok(noDiag.includes("chose not to include"));
});
test("defang", () => assert.equal(defang("a@b"), "a@\u200bb"));

test("user token is optional and never part of the stored report", () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.abcDEF123_-";
  assert.equal(userToken({ user_token: jwt }), jwt);
  assert.equal(userToken({}), null);
  assert.equal(userToken({ user_token: "bad token with spaces and more" }), null);
  const c = checkReport({ kind: "bug", message: "x", install_id: "abcdef12", user_token: jwt });
  assert.equal(c.ok, true);
  assert.equal("user_token" in c.report, false);
  assert.match(issueBody(c.report, "id1", true), /Account \| signed in/);
  assert.match(issueBody(c.report, "id1"), /Account \| not signed in/);
});
