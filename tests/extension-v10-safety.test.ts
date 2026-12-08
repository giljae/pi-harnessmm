import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx } from "./support/fake-pi.ts";
import harnessmm from "../extensions/harnessmm.ts";

const v8Cand = (tool: string, args: object) => ({
  candidate_id: "A",
  predecessor_id: "root",
  tool,
  arguments: args,
  guard: { return_code: 0 },
  required_receipt_fields: ["return_code"],
  expected_local_cost: { selector_upper_tokens: 8192 },
  dependency_ids: [],
  args_resolved: true,
  requires_new_reasoning: false,
  depends_only_on_public_receipt: true,
  native_action_is_literal: true,
});

const v6Cand = (tool: string, args: object) => ({
  candidate_id: "A",
  predecessor_id: "root",
  tool,
  arguments: args,
  guard: { return_code: 0 },
  required_receipt_fields: ["return_code"],
  expected_local_cost: { selector_upper_tokens: 8192 },
  dependency_ids: [],
});

const v10Branch = (plan: object[]) => [
  {
    type: "message",
    message: {
      role: "assistant",
      usage: { totalTokens: 5000 },
      content: [{ type: "toolCall", id: "call_root", name: "terminal", arguments: { command: "true", chisel_plan: plan } }],
    },
  },
];

const v6Branch = (text: string) => [
  {
    type: "message",
    message: {
      role: "assistant",
      usage: { totalTokens: 5000 },
      content: [
        { type: "text", text },
        { type: "toolCall", id: "call_root", name: "terminal", arguments: { command: "true" } },
      ],
    },
  },
];

const execute = async (branch: unknown[], params: object) => {
  const { api, tools } = createFakePi();
  harnessmm(api);
  const ctx = createFakeCtx(branch, { reply: "A" });
  const result = (await tools.get("terminal").execute("call_root", params, undefined, undefined, ctx)) as {
    details: { substituted: number };
  };
  return { ctx, result };
};

const runV10 = async (plan: object[]) => {
  process.env.HARNESSMM_POLICY = JSON.stringify({ version: 10, enabled: true, maximum_candidates: 16, maximum_fast_steps: 8, maximum_public_bytes: 65536 });
  process.env.HARNESSMM_TRAIN_PRIORS = JSON.stringify({ phase: "train", categories: { edit_or_build: { phase: "train", median_tokens: 12000 } } });
  return execute(v10Branch(plan), { command: "true", chisel_plan: plan });
};

const runV6 = async (text: string) => {
  process.env.HARNESSMM_POLICY = JSON.stringify({ version: 6, enabled: true, maximum_candidates: 16, maximum_fast_steps: 8, maximum_public_bytes: 65536 });
  delete process.env.HARNESSMM_TRAIN_PRIORS;
  return execute(v6Branch(text), { command: "true" });
};

test("a v10 bank naming an out-of-scope tool is an invalid bank, not a throw", async () => {
  const { ctx, result } = await runV10([v8Cand("mcp__x", { x: 1 })]);
  assert.equal(ctx.executed.length, 0);
  assert.equal(result.details.substituted, 0);
});

test("a v6 text bank still substitutes", async () => {
  const text = `<CHISEL_PLAN>${JSON.stringify({ candidates: [v6Cand("terminal", { command: "echo hi" })] })}</CHISEL_PLAN>`;
  const { ctx, result } = await runV6(text);
  assert.deepEqual(ctx.executed.map(item => item.args), [{ command: "echo hi" }]);
  assert.equal(result.details.substituted, 1);
});
