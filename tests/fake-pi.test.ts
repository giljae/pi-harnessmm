import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx } from "./support/fake-pi.ts";

test("the harness captures handlers and drives a tool_result", async () => {
  const { api, handlers } = createFakePi();
  let seen = false;
  api.on("tool_result", async () => { seen = true; });
  assert.equal(typeof handlers.get("tool_result")?.[0], "function");
  await handlers.get("tool_result")![0]({}, createFakeCtx([]));
  assert.equal(seen, true);
});

test("the fake context records executed tools", async () => {
  const ctx = createFakeCtx([]);
  await ctx.executeTool("terminal", { command: "echo hi" });
  assert.deepEqual(ctx.executed[0], { name: "terminal", args: { command: "echo hi" } });
});

test("the fake api reports the configured active tools", () => {
  const { api } = createFakePi({ activeTools: ["terminal", "read"] });
  assert.deepEqual((api as unknown as { getActiveTools(): string[] }).getActiveTools(), ["terminal", "read"]);
});
