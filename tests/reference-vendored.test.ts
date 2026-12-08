// Ruling: dynamic import uses a computed URL so tsc does not require type
// declarations for the vendored reference .mjs files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("the vendored reference exports the modules the parity check needs", async () => {
  const cot = await import(new URL("./reference/cot_jev.mjs", import.meta.url).href);
  const sar = await import(new URL("./reference/sar_v2.mjs", import.meta.url).href);
  const admission = await import(new URL("./reference/sar_admission.mjs", import.meta.url).href);
  assert.equal(typeof cot.parseBank, "function");
  assert.equal(typeof sar.localGuard, "function");
  assert.equal(typeof sar.deterministicAdmission, "function");
  assert.equal(typeof sar.ExecutableSubdag, "function");
  assert.equal(typeof admission.admit, "function");
});

test("the parity check runs against the vendored reference and reports comparisons", () => {
  const run = spawnSync("node", ["scripts/parity-check.mjs"], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /parity check passed: \d+ comparisons, 0 disagreements/);
});
