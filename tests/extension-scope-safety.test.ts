import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx, type FakeContextOptions } from "./support/fake-pi.ts";
import harnessmm from "../extensions/harnessmm.ts";

type Candidate = {
  candidate_id: string;
  predecessor_id: string;
  tool: string;
  arguments: object;
  guard: Record<string, unknown>;
  required_receipt_fields: string[];
  expected_local_cost: { selector_upper_tokens: number };
  dependency_ids: string[];
};

const cand = (id: string, predecessor: string, tool: string, args: object, guard: Record<string, unknown> = { return_code: 0 }): Candidate => ({
  candidate_id: id,
  predecessor_id: predecessor,
  tool,
  arguments: args,
  guard,
  required_receipt_fields: ["return_code"],
  expected_local_cost: { selector_upper_tokens: 8192 },
  dependency_ids: [],
});

const plan = (candidates: Candidate[]) => `<CHISEL_PLAN>${JSON.stringify({ candidates })}</CHISEL_PLAN>`;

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

const run = async (scope: string, text: string, options: FakeContextOptions = {}) => {
  process.env.HARNESSMM_TOOL_SCOPE = scope;
  const { api, tools } = createFakePi();
  harnessmm(api);
  const ctx = createFakeCtx(branch(text), options);
  const result = (await tools
    .get("terminal")
    .execute("call_root", { command: "true" }, undefined, undefined, ctx)) as {
    details: { substituted: number; outcome: string };
  };
  return { ctx, result };
};

test("an out-of-scope tool name is a contract violation under curated", async () => {
  const { ctx, result } = await run("curated", plan([cand("A", "root", "mcp__x", { x: 1 })]));
  assert.equal(ctx.executed.length, 0);
  assert.equal(result.details.substituted, 0);
});

test("a failing successor breaks the chain before the next one runs", async () => {
  const { ctx, result } = await run(
    "curated",
    plan([cand("A", "root", "read", { path: "x" }), cand("B", "A", "grep", { pattern: "y" })]),
    { errors: { read: "boom" } },
  );
  assert.deepEqual(ctx.executed.map(item => item.name), ["read"]);
  assert.equal(result.details.outcome, "failed");
});

test("a terminal-only bank still runs under the reference scope", async () => {
  const { ctx, result } = await run("reference", plan([cand("A", "root", "terminal", { command: "echo hi" })]));
  assert.deepEqual(ctx.executed.map(item => item.name), ["terminal"]);
  assert.equal(result.details.substituted, 1);
});
