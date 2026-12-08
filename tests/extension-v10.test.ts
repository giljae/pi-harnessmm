import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx } from "./support/fake-pi.ts";
import harnessmm from "../extensions/harnessmm.ts";

const cand = {
  candidate_id: "A",
  predecessor_id: "root",
  tool: "terminal",
  arguments: { command: "echo hi" },
  guard: { return_code: 0 },
  required_receipt_fields: ["return_code"],
  expected_local_cost: { selector_upper_tokens: 8192 },
  dependency_ids: [],
  args_resolved: true,
  requires_new_reasoning: false,
  depends_only_on_public_receipt: true,
  native_action_is_literal: true,
};

const branch = (extra: object) => [
  {
    type: "message",
    message: {
      role: "assistant",
      usage: { totalTokens: 5000 },
      content: [{ type: "toolCall", id: "call_root", name: "terminal", arguments: { command: "true", ...extra } }],
    },
  },
];

const run = async (extra: object) => {
  process.env.HARNESSMM_POLICY = JSON.stringify({ version: 10, enabled: true, maximum_candidates: 16, maximum_fast_steps: 8, maximum_public_bytes: 65536 });
  process.env.HARNESSMM_TRAIN_PRIORS = JSON.stringify({ phase: "train", categories: { edit_or_build: { phase: "train", median_tokens: 12000 } } });
  const { api, tools } = createFakePi();
  harnessmm(api);
  const ctx = createFakeCtx(branch(extra), { reply: "A" });
  const result = (await tools
    .get("terminal")
    .execute("call_root", { command: "true", ...extra }, undefined, undefined, ctx)) as { details: { substituted: number } };
  return { ctx, result };
};

test("a v10 chisel_plan bank succeeds and the successor sees clean arguments", async () => {
  const { ctx, result } = await run({ chisel_plan: [cand] });
  assert.deepEqual(ctx.executed.map(item => item.args), [{ command: "echo hi" }]);
  assert.equal(result.details.substituted, 1);
});

test("a v10 turn with no chisel_plan runs the root and substitutes nothing", async () => {
  const { ctx, result } = await run({});
  assert.equal(ctx.executed.length, 0);
  assert.equal(result.details.substituted, 0);
});

test("the v10 prompt guideline names the chisel_plan argument", () => {
  process.env.HARNESSMM_POLICY = JSON.stringify({ version: 10, enabled: true, maximum_candidates: 16, maximum_fast_steps: 8, maximum_public_bytes: 65536 });
  const { api, tools } = createFakePi();
  harnessmm(api);
  const guidelines = (tools.get("terminal").promptGuidelines as string[]).join(" ");
  assert.match(guidelines, /chisel_plan/);
});
