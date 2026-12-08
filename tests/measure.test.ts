import { test } from "node:test";
import assert from "node:assert/strict";
import { piArgs, scopeEnv, usageFromJsonl } from "../src/measure.ts";

const line = (event: object) => JSON.stringify(event);

test("assistant usage is summed and user messages are ignored", () => {
  const text = [
    line({ type: "message_end", message: { role: "user", content: "hi" } }),
    line({ type: "message_end", message: { role: "assistant", usage: { totalTokens: 100 } } }),
    line({ type: "message_end", message: { role: "assistant", usage: { totalTokens: 250 } } }),
  ].join("\n");
  assert.deepEqual(usageFromJsonl(text), { tokens: 350, assistantMessages: 2 });
});

test("a run with no assistant usage reports null, not zero", () => {
  assert.deepEqual(usageFromJsonl('{"type":"agent_start"}'), { tokens: null, assistantMessages: 0 });
});

test("bad lines are skipped", () => {
  assert.deepEqual(
    usageFromJsonl("not json\n" + line({ type: "message_end", message: { role: "assistant", usage: { totalTokens: 5 } } })),
    { tokens: 5, assistantMessages: 1 },
  );
});

test("argv and env select the scope", () => {
  assert.deepEqual(piArgs("do the thing"), ["--mode", "json", "--print", "--no-session", "do the thing"]);
  assert.deepEqual(scopeEnv("curated"), { HARNESSMM_TOOL_SCOPE: "curated" });
});
