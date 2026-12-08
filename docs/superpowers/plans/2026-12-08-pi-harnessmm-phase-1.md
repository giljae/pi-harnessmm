# pi-harnessmm Phase 1 (Configurable Tool Scope) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a bank name tools beyond `terminal`, behind a `HARNESSMM_TOOL_SCOPE` policy knob that defaults to the reference-faithful `reference` scope.

**Architecture:** The contract layer (`policy`, `guard`, `admission`, `bank`, `controller`) is unchanged. Add two focused units: `src/scope.ts` (scope config and allowed-tool resolution) and `src/receipt.ts` (normalize any pi tool result to the canonical `{return_code, stdout, stderr}` receipt). For scopes other than `reference`, orchestration runs from `tool_call`/`tool_result` hooks so any tool can be a bank root; the `reference` scope keeps the proven in-tool path untouched. An `AsyncLocalStorage` flag stops nested dispatch from re-orchestrating.

**Tech Stack:** As Phase 0 — TypeScript (NodeNext, type stripping), Node's built-in test runner, the pi extension API, npm.

**Spec:** `docs/superpowers/specs/2026-12-08-pi-harnessmm-extended-design.md`

## Scope

This plan is **Phase 1a: the mechanism**. The `HARNESSMM_TOOL_SCOPE` knob, receipt normalization, and hook-based orchestration land with **default `reference`** and `curated`/`any` opt-in. Phase 1b (a separate plan) adds the token-accounting harness and flips the default to `curated` **only if** it clears the bar. No phrase in the README may claim a measured saving until then.

## Global Constraints

- pi >= 1.4.0; Node >= 22.19; Apache-2.0; naming and attribution unchanged from Phase 0.
- The frozen `Policy` (and `validateCotJev`) must not gain keys: the tool scope is separate config, or the byte-parity suite breaks.
- Default scope is `reference`: identical behavior to today. `curated` and `any` are opt-in.
- The parity suite (`npm run parity`) and all Phase 0 tests stay green.
- A receipt a guard reads must be the exact normalized receipt, never a prediction.
- No unmeasured token-savings claims anywhere.

## Review Focus

The five input classes or failure modes most likely to bite a user of this change. Each gets a test in the owning task.

1. **`reference` behavior changes after the change.** Expect a terminal root with a holding guard to still execute successors exactly as before. → Task 4.
2. **Nested dispatch re-enters orchestration and loops.** Expect a successor executed via `ctx.executeTool` not to start a second bank run. → Task 4.
3. **A non-terminal tool whose result is unreadable is executed anyway.** Expect an unreadable receipt to defer to the model. → Tasks 2 and 5.
4. **The frozen policy gains a key and the parity suite breaks.** Expect `validateCotJev` to still reject any extra key. → Task 1.
5. **An unknown tool name is admitted.** Expect a bank naming a tool outside the active scope to be rejected at parse. → Task 5.

---

### Task 1: Tool-scope config

**Files:**
- Create: `src/scope.ts`
- Test: `tests/scope.test.ts`

**Interfaces:**
- Produces: `type ToolScope = "reference" | "curated" | "any"`; `parseToolScope(value: string | undefined): ToolScope`; `CURATED_TOOL_NAMES: readonly string[]`; `allowedToolNames(scope: ToolScope, available: readonly string[]): string[]`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/scope.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { CURATED_TOOL_NAMES, allowedToolNames, parseToolScope } from "../src/scope.ts";

test("an unset or blank scope is the reference scope", () => {
  assert.equal(parseToolScope(undefined), "reference");
  assert.equal(parseToolScope(""), "reference");
});

test("a known scope parses and an unknown one is refused", () => {
  assert.equal(parseToolScope("curated"), "curated");
  assert.equal(parseToolScope("any"), "any");
  assert.throws(() => parseToolScope("all"), /Invalid HARNESSMM_TOOL_SCOPE/);
});

test("reference allows only terminal and curated allows the named tools it has", () => {
  const available = ["terminal", "read", "edit", "mcp__x"];
  assert.deepEqual(allowedToolNames("reference", available), ["terminal"]);
  assert.deepEqual(allowedToolNames("curated", available), available.filter(n => CURATED_TOOL_NAMES.includes(n)));
  assert.deepEqual(allowedToolNames("any", available), available);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/scope.test.ts`
Expected: FAIL — cannot find module `../src/scope.ts`.

- [ ] **Step 3: Implement `src/scope.ts`**

`parseToolScope` returns `"reference"` for `undefined`/`""`, each known literal for itself, and throws `Invalid HARNESSMM_TOOL_SCOPE: <value>` otherwise. `CURATED_TOOL_NAMES` is `["terminal", "bash", "read", "grep", "find", "ls", "edit", "write"]`. `allowedToolNames` returns `["terminal"]` for `reference`, the available names filtered by `CURATED_TOOL_NAMES` for `curated`, and all available names for `any`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/scope.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/scope.ts tests/scope.test.ts
git commit -m "feat: add HARNESSMM_TOOL_SCOPE config"
```

---

### Task 2: Receipt normalization

**Files:**
- Create: `src/receipt.ts`
- Test: `tests/receipt.test.ts`

**Interfaces:**
- Consumes: `TerminalReceipt` from `src/terminal.ts`.
- Produces: `normalizeReceipt(toolName: string, result: { isError?: boolean; content?: unknown }): TerminalReceipt`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/receipt.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeReceipt } from "../src/receipt.ts";

const text = (s: string) => [{ type: "text", text: s }];

test("a terminal result passes its JSON receipt through unchanged", () => {
  const r = normalizeReceipt("terminal", { isError: false, content: text(JSON.stringify({ return_code: 0, stdout: "ok", stderr: null })) });
  assert.deepEqual(r, { return_code: 0, stdout: "ok", stderr: null });
});

test("a generic text result becomes return_code 0 stdout text stderr null", () => {
  const r = normalizeReceipt("read", { isError: false, content: text("file contents") });
  assert.deepEqual(r, { return_code: 0, stdout: "file contents", stderr: null });
});

test("a failed generic result is return_code 1 with the text in stdout and stderr", () => {
  const r = normalizeReceipt("edit", { isError: true, content: text("old text not found") });
  assert.equal(r.return_code, 1);
  assert.equal(r.stdout, "old text not found");
  assert.equal(r.stderr, "old text not found");
});

test("an unreadable terminal body is not mistaken for a receipt", () => {
  const r = normalizeReceipt("terminal", { isError: false, content: text("not json") });
  assert.equal(r.return_code, 0);
  assert.equal(r.stdout, "not json");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/receipt.test.ts`
Expected: FAIL — cannot find module `../src/receipt.ts`.

- [ ] **Step 3: Implement `src/receipt.ts`**

Join `content` parts' `text` fields with `\n` (ignore non-text parts). For `toolName === "terminal"`, try `JSON.parse`; when the parsed value is an object with an integer `return_code` and string `stdout`, return it. Otherwise build `{ return_code: isError ? 1 : 0, stdout: joined, stderr: isError ? joined : null }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/receipt.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/receipt.ts tests/receipt.test.ts
git commit -m "feat: normalize tool results to canonical receipts"
```

---

### Task 3: Fake-pi test harness

**Files:**
- Create: `tests/support/fake-pi.ts`
- Test: `tests/support/fake-pi.test.ts`

**Interfaces:**
- Produces: `createFakePi(): { api: ExtensionAPI; handlers: Map<string, Function[]>; tools: Map<string, ToolDefinition>; commands: Map<string, unknown> }` and `createFakeCtx(branch: unknown[]): ExtensionContext & { executed: Array<{ name: string; args: unknown }> }`.

Read the real `ExtensionAPI` / `ExtensionContext` types from `@earendil-works/pi-coding-agent` first and implement only the surface the extension uses: `on`, `registerTool`, `registerCommand`, `appendEntry`, and on the context `sessionManager.{getBranch,getSessionId}`, `executeTool`, `modelRegistry.complete`, `model`, `ui.notify`, `cwd`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/support/fake-pi.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx } from "./fake-pi.ts";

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
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/support/fake-pi.test.ts`
Expected: FAIL — cannot find module `./fake-pi.ts`.

- [ ] **Step 3: Implement `tests/support/fake-pi.ts`**

Return an `api` whose `on` pushes the handler into `handlers`, `registerTool` stores into `tools`, `registerCommand` into `commands`, and `appendEntry` into an exported log. `createFakeCtx` returns `sessionManager.getBranch: () => branch`, an `executeTool` that pushes `{ name, args }` into `executed` and returns `{ result: { content: [{ type: "text", text: JSON.stringify({ return_code: 0, stdout: "", stderr: null }) }] } }`, and a `modelRegistry.complete` returning a one-text-part message.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/support/fake-pi.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tests/support/fake-pi.ts tests/support/fake-pi.test.ts
git commit -m "test: add a fake-pi harness for extension-level tests"
```

---

### Task 4: Hook-based orchestration for non-reference scopes

**Files:**
- Modify: `extensions/harnessmm.ts`
- Test: `tests/extension-scope.test.ts`

**Interfaces:**
- Consumes: `parseToolScope`, `allowedToolNames` (Task 1); `normalizeReceipt` (Task 2); `createFakePi`, `createFakeCtx` (Task 3).
- Produces: `pi.on("tool_call")` and `pi.on("tool_result")` handlers that orchestrate only when `scope !== "reference"` and only for a captured bank root.

- [ ] **Step 1: Write the failing test**

```ts
// tests/extension-scope.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx } from "./support/fake-pi.ts";
// build a branch whose last assistant message holds a bank + one tool call,
// then load the extension with HARNESSMM_TOOL_SCOPE=curated and drive tool_result.
```

The assertions: (a) with scope `reference`, the `tool_result` handler returns `undefined`; (b) with scope `curated`, a bank rooted at `read` whose guard holds dispatches its successor through `ctx.executed`; (c) a nested dispatch (the flag set) returns `undefined`.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/extension-scope.test.ts`
Expected: FAIL — the handlers do not exist.

- [ ] **Step 3: Implement the hooks in `extensions/harnessmm.ts`**

Add `const scope = parseToolScope(process.env.HARNESSMM_TOOL_SCOPE);`. In `pi.on("tool_call")`, when `scope !== "reference"` and `dispatch.getStore() !== true`, capture the turn's bank keyed by `event.toolCallId`. In `pi.on("tool_result")`, when `scope !== "reference"`, `dispatch.getStore() !== true`, and a captured bank exists for `event.toolCallId`, run the existing controller loop against `normalizeReceipt(event.toolName, event)`, dispatch successors with `dispatch.run(true, () => ctx.executeTool(name, args))`, and return `{ content, details }` with the successor receipts appended. Leave the `terminal` tool's `reference` path exactly as it is.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/extension-scope.test.ts`
Expected: PASS. Then run `npm test` — all green, including the Phase 0 terminal tests.

- [ ] **Step 5: Commit**

```bash
git add extensions/harnessmm.ts tests/extension-scope.test.ts
git commit -m "feat: orchestrate non-terminal roots from hooks"
```

---

### Task 5: Curated scope end to end

**Files:**
- Modify: `extensions/harnessmm.ts`
- Test: `tests/extension-curated.test.ts`

**Interfaces:**
- Consumes: `allowedToolNames` (Task 1), the hooks (Task 4).
- Produces: bank parsing against the scope's allowed tool contracts, so a candidate naming a tool outside the scope is a contract violation.

- [ ] **Step 1: Write the failing test**

Assert that with scope `curated`, a bank naming `read` parses and a successor runs; a bank naming `mcp__x` throws `BankContractError`; and a `read` root whose receipt is unreadable defers instead of executing.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/extension-curated.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Build the tool contract list for `parseBank` from `allowedToolNames(scope, activeToolNames)` and the registered tools' schemas (for `scoped`, pass a schema per allowed tool; `read`/`grep`/etc. accept their built-in input schema). Route every root receipt through `normalizeReceipt`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/extension-curated.test.ts` then `npm test`
Expected: PASS, whole suite green.

- [ ] **Step 5: Commit**

```bash
git add extensions/harnessmm.ts tests/extension-curated.test.ts
git commit -m "feat: parse and run banks for the curated tool scope"
```

---

### Task 6: Document the scope knob

**Files:**
- Modify: `README.md`, `README.ko.md`, `CHANGELOG.md`

- [ ] **Step 1: Update both READMEs**

In `## Configuration`, state that `HARNESSMM_TOOL_SCOPE` accepts `reference` (default), `curated`, and `any`, and that `reference` is the default because the curated scope has not been measured against the bar. Remove the "not yet implemented" note for the tool scope only; leave the other planned items.

- [ ] **Step 2: Update the changelog**

Add a `## [0.2.0]` entry: configurable tool scope, default `reference`; receipt normalization; hook-based orchestration for non-terminal roots.

- [ ] **Step 3: Run the suite and commit**

Run: `npm test`
Expected: green, including `tests/readme.test.ts`.

```bash
git add README.md README.ko.md CHANGELOG.md
git commit -m "docs: document HARNESSMM_TOOL_SCOPE"
```

---

## Self-Review

- **Spec coverage:** Phase 1a covers the spec's "any-tool reuse" mechanism items (receipt normalization, generalized bank validation, configurable scope) and its safety default. The spec's measurement gate is Phase 1b, stated in Scope.
- **Step scan:** each step is one action with a checkable result; code blocks are test assertions, signatures, and commands.
- **Type/name consistency:** `parseToolScope`, `allowedToolNames`, `CURATED_TOOL_NAMES`, `normalizeReceipt`, `createFakePi`, `createFakeCtx`, `dispatch` are used with the same names across tasks.
- **Review Focus:** all five lines have an owning task and a test.
- **Proportion:** the plan pins decisions (names, signatures, defaults) and leaves the hook bodies to the implementer, who reads `extensions/harnessmm.ts` and the pi types.
