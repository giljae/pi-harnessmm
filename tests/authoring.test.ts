import { test } from "node:test";
import assert from "node:assert/strict";
import { withChiselPlan } from "../src/authoring.ts";

const message = (args: object) => ({
  role: "assistant" as const,
  content: [{ type: "tool-call" as const, id: "c1", name: "terminal", arguments: JSON.stringify(args) }],
});

test("a v10 chisel_plan becomes a text bank and leaves the arguments", () => {
  const out = withChiselPlan(message({ command: "make", chisel_plan: [{ candidate_id: "A" }] }), 10);
  const call = out!.content.find(part => part.type === "tool-call") as { arguments: string };
  assert.deepEqual(JSON.parse(call.arguments), { command: "make" });
  assert.ok(out!.content.some(part => part.type === "text" && part.text.includes('{"candidates":[{"candidate_id":"A"}]}')));
});

test("a v10 message with no chisel_plan is unchanged", () => {
  const input = message({ command: "make" });
  assert.deepEqual(withChiselPlan(input, 10), input);
});

test("a v6 message is unchanged", () => {
  const input = message({ command: "make", chisel_plan: [] });
  assert.deepEqual(withChiselPlan(input, 6), input);
});
