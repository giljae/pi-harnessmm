import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx, type FakeContextOptions } from "./support/fake-pi.ts";
import harnessmm from "../extensions/harnessmm.ts";

const cand = (id: string, command: string) => ({
  candidate_id: id,
  predecessor_id: "root",
  tool: "terminal",
  arguments: { command },
  guard: { return_code: 0 },
  required_receipt_fields: ["return_code"],
  expected_local_cost: { selector_upper_tokens: 8192 },
  dependency_ids: [],
});

const plan = (candidates: object[]) => `<CHISEL_PLAN>${JSON.stringify({ candidates })}</CHISEL_PLAN>`;

const branch = (text: string) => [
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

const run = async (options: FakeContextOptions) => {
  process.env.HARNESSMM_POLICY = JSON.stringify({ version: 7, enabled: true, maximum_candidates: 16, maximum_fast_steps: 8, maximum_public_bytes: 65536 });
  const { api, tools } = createFakePi();
  harnessmm(api);
  const ctx = createFakeCtx(branch(plan([cand("A", "echo a"), cand("B", "echo b")])), options);
  await tools.get("terminal").execute("call_root", { command: "true" }, undefined, undefined, ctx);
  return ctx;
};

test("a confident classifier choice selects that candidate", async () => {
  const ctx = await run({ classifierModel: { id: "fake-classifier" }, classifier: { choice: "B", confidence: 0.9 } });
  assert.deepEqual(ctx.executed.map(item => item.args), [{ command: "echo b" }]);
});

test("with no classifier the single-token selector runs", async () => {
  const ctx = await run({ reply: "B" });
  assert.deepEqual(ctx.executed.map(item => item.args), [{ command: "echo b" }]);
});
