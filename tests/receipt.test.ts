import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeReceipt } from "../src/receipt.ts";

const text = (s: string) => [{ type: "text", text: s }];

test("a terminal result passes its JSON receipt through unchanged", () => {
  const r = normalizeReceipt("terminal", { isError: false, content: text(JSON.stringify({ return_code: 0, stdout: "ok", stderr: null })) });
  assert.deepEqual(r, { return_code: 0, stdout: "ok", stderr: null });
});

test("a generic text result becomes return_code 0 stdout text stderr null", () => {
  const r = normalizeReceipt("read", { isError: false, content: text("file contents") });
  assert.deepEqual(r, { return_code: 0, stdout: "file contents", stderr: null });
});

test("a failed generic result is return_code 1 with the text in stdout and stderr", () => {
  const r = normalizeReceipt("edit", { isError: true, content: text("old text not found") });
  assert.equal(r.return_code, 1);
  assert.equal(r.stdout, "old text not found");
  assert.equal(r.stderr, "old text not found");
});

test("an unreadable terminal body is not mistaken for a receipt", () => {
  const r = normalizeReceipt("terminal", { isError: false, content: text("not json") });
  assert.equal(r.return_code, 0);
  assert.equal(r.stdout, "not json");
});
