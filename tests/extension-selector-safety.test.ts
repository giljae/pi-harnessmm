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
  const result = (await tools
    .get("terminal")
    .execute("call_root", { command: "true" }, undefined, undefined, ctx)) as { details: { events: Array<{ kind: string; path?: string }> } };
  return { ctx, result };
};

const paths = (result: { details: { events: Array<{ kind: string; path?: string }> } }) =>
  result.details.events.filter(event => event.kind === "jev/selector-path").map(event => event.path);

test("a classifier choice that is not eligible abstains", async () => {
  const { ctx, result } = await run({ classifierModel: { id: "c" }, classifier: { choice: "C", confidence: 0.9 } });
  assert.equal(ctx.executed.length, 0);
  assert.deepEqual(paths(result), ["classifier"]);
});

test("a classifier error falls back to the token path", async () => {
  const { ctx, result } = await run({ classifierModel: { id: "c" }, classifier: { choice: "A", confidence: 0.9, stopReason: "error" }, reply: "B" });
  assert.deepEqual(ctx.executed.map(item => item.args), [{ command: "echo b" }]);
  assert.deepEqual(paths(result), ["token"]);
});

test("a low-confidence classifier choice abstains", async () => {
  const { ctx, result } = await run({ classifierModel: { id: "c" }, classifier: { choice: "A", confidence: 0.2 } });
  assert.equal(ctx.executed.length, 0);
  assert.deepEqual(paths(result), ["classifier"]);
});
