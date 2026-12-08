import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx } from "./support/fake-pi.ts";
import harnessmm from "../extensions/harnessmm.ts";

const bank = (tool: string, args: object) =>
  `<CHISEL_PLAN>${JSON.stringify({
    candidates: [
      {
        candidate_id: "A",
        predecessor_id: "root",
        tool,
        arguments: args,
        guard: { return_code: 0 },
        required_receipt_fields: ["return_code"],
        expected_local_cost: { selector_upper_tokens: 8192 },
        dependency_ids: [],
      },
    ],
  })}</CHISEL_PLAN>`;

const branch = (plan: string) => [
  {
    type: "message",
    message: {
      role: "assistant",
      usage: { totalTokens: 5000 },
      content: [
        { type: "text", text: plan },
        { type: "toolCall", id: "call_root", name: "terminal", arguments: { command: "true" } },
      ],
    },
  },
];

const run = async (scope: string, plan: string) => {
  process.env.HARNESSMM_TOOL_SCOPE = scope;
  const { api, tools } = createFakePi();
  harnessmm(api);
  const ctx = createFakeCtx(branch(plan));
  const result = (await tools.get("terminal").execute("call_root", { command: "true" }, undefined, undefined, ctx)) as {
    details: { substituted: number };
  };
  return { ctx, result };
};

test("under the default reference scope a bank may name only terminal", async () => {
  const { ctx, result } = await run("", bank("read", { path: "x" }));
  assert.equal(ctx.executed.length, 0);
  assert.equal(result.details.substituted, 0);
});

test("under the curated scope a read successor is dispatched and certified", async () => {
  const { ctx, result } = await run("curated", bank("read", { path: "x" }));
  assert.deepEqual(ctx.executed[0], { name: "read", args: { path: "x" } });
  assert.equal(result.details.substituted, 1);
});

test("the prompt guidelines name the allowed tools even before terminal is active", () => {
  process.env.HARNESSMM_TOOL_SCOPE = "reference";
  const { api, tools } = createFakePi({ activeTools: ["read", "edit"] });
  harnessmm(api);
  const guidelines = (tools.get("terminal").promptGuidelines as string[]).join(" ");
  assert.match(guidelines, /one of: terminal\./);
});
