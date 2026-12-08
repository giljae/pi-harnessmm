import { test } from "node:test";
import assert from "node:assert/strict";
import { CURATED_TOOL_NAMES, allowedToolNames, parseToolScope } from "../src/scope.ts";

test("an unset or blank scope is the reference scope", () => {
  assert.equal(parseToolScope(undefined), "reference");
  assert.equal(parseToolScope(""), "reference");
});

test("a known scope parses and an unknown one is refused", () => {
  assert.equal(parseToolScope("curated"), "curated");
  assert.equal(parseToolScope("any"), "any");
  assert.throws(() => parseToolScope("all"), /Invalid HARNESSMM_TOOL_SCOPE/);
});

test("reference allows only terminal and curated allows the named tools it has", () => {
  const available = ["terminal", "read", "edit", "mcp__x"];
  assert.deepEqual(allowedToolNames("reference", available), ["terminal"]);
  assert.deepEqual(allowedToolNames("curated", available), available.filter(n => CURATED_TOOL_NAMES.includes(n)));
  assert.deepEqual(allowedToolNames("any", available), available);
});
