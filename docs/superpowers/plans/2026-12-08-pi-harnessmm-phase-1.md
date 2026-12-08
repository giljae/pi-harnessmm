# pi-harnessmm Phase 1 (Configurable Successor Tool Scope) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a bank's follow-up actions name tools beyond `terminal`, behind a `HARNESSMM_TOOL_SCOPE` knob that defaults to the reference-faithful `reference` scope.

**Architecture:** The contract layer (`policy`, `guard`, `admission`, `bank`, `controller`) is unchanged. Add two focused units: `src/scope.ts` (scope config and allowed-tool resolution) and `src/receipt.ts` (normalize any pi tool result to the canonical `{return_code, stdout, stderr}` receipt). Orchestration stays inside the `terminal` tool — on pi, only a tool's `execute()` receives `ctx.executeTool()`, so the orchestrator must be the root; the scope limits which tools a bank's **successors** may name. Successors dispatch through `ctx.executeTool` and the normalizer.

**Tech Stack:** As Phase 0 — TypeScript (NodeNext, type stripping), Node's built-in test runner, the pi extension API, npm.

**Spec:** `docs/superpowers/specs/2026-12-08-pi-harnessmm-extended-design.md`

## Scope

This plan is **Phase 1a: the mechanism**. The `HARNESSMM_TOOL_SCOPE` knob, receipt normalization, and scope-aware successor dispatch land with **default `reference`** and `curated`/`any` opt-in. Phase 1b (a separate plan) adds the token-accounting harness and flips the default to `curated` **only if** it clears the bar. No README claim of a measured saving until then.

**Explicit non-goal:** a non-`terminal` **root**. pi does not expose `executeTool` to lifecycle hooks, and rooting at another tool would require overriding pi's built-ins; it is deferred and adds no token saving over successors.

Tasks 1–3 are already complete (commits on `main`); they are kept here for the record. Execution resumes at Task 4.

## Global Constraints

- pi >= 1.4.0; Node >= 22.19; Apache-2.0; naming and attribution unchanged from Phase 0.
- The frozen `Policy` (and `validateCotJev`) must not gain keys: the tool scope is separate config.
- Default scope is `reference`: identical behavior to today. `curated` and `any` are opt-in.
- The parity suite (`npm run parity`) and all Phase 0 tests stay green.
- A receipt a guard reads must be the exact normalized receipt, never a prediction.
- No unmeasured token-savings claims anywhere.

## Review Focus

The five input classes or failure modes most likely to bite a user of this change. Each gets a test in the owning task.

1. **`reference` behavior changes.** Expect a `terminal`-only bank still to execute exactly as before. → Task 5.
2. **A successor naming an out-of-scope tool is executed.** Expect a bank naming a tool outside the active scope to be rejected at parse. → Tasks 4 and 5.
3. **A non-terminal successor whose result is unreadable is certified anyway.** Expect an unreadable receipt to defer to the model. → Task 5.
4. **The frozen policy gains a key and the parity suite breaks.** Expect `validateCotJev` to still reject any extra key. → Task 1 (done).
5. **The model authors a candidate naming a tool it cannot use.** Expect the prompt guidelines to name the allowed tools. → Task 4.

---

### Task 1: Tool-scope config — done

**Files:** `src/scope.ts`, `tests/scope.test.ts`.

Produces: `type ToolScope = "reference" | "curated" | "any"`; `parseToolScope(value: string | undefined): ToolScope` (default `reference`, unknown throws); `CURATED_TOOL_NAMES`; `allowedToolNames(scope, available): string[]`. Complete: `npm test` → 56 pass.

---

### Task 2: Receipt normalization — done

**Files:** `src/receipt.ts`, `tests/receipt.test.ts`.

Produces: `normalizeReceipt(toolName: string, result: { isError?: boolean; content?: unknown }): TerminalReceipt`. Complete: `npm test` → 60 pass.

---

### Task 3: Fake-pi harness — done

**Files:** `tests/support/fake-pi.ts`, `tests/fake-pi.test.ts`.

Produces: `createFakePi()` → `{ api, handlers, tools, commands, entries }`; `createFakeCtx(branch, options?)` → context with `executed` and `executeTool`. Complete: `npm test` → 62 pass.

---

### Task 4: Scope-aware successor dispatch

**Files:**
- Modify: `extensions/harnessmm.ts`
- Modify: `tests/support/fake-pi.ts` (add `getActiveTools`)
- Test: `tests/extension-scope.test.ts`

**Interfaces:**
- Consumes: `parseToolScope`, `allowedToolNames` (Task 1); `normalizeReceipt` (Task 2); `createFakePi`, `createFakeCtx` (Task 3).
- Produces: the `terminal` tool parses a bank against the scope's allowed tools and dispatches successors through `ctx.executeTool` + `normalizeReceipt`; `promptGuidelines` name the allowed tools.

- [ ] **Step 1: Extend the fake harness with `getActiveTools`**

Add to `createFakePi` a `getActiveTools()` returning a configurable active-tool list (default `["terminal","read","edit","grep","find","ls","write","bash"]`), and thread it onto `api`. Its own test in `tests/fake-pi.test.ts` asserts the default list is returned.

- [ ] **Step 2: Write the failing test**

```ts
// tests/extension-scope.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi, createFakeCtx } from "./support/fake-pi.ts";
import harnessmm from "../extensions/harnessmm.ts";

const bank = (tool: string, args: object) =>
  `<CHISEL_PLAN>${JSON.stringify({ candidates: [{ candidate_id: "A", predecessor_id: "root", tool, arguments: args, guard: { return_code: 0 }, required_receipt_fields: ["return_code"], expected_local_cost: { selector_upper_tokens: 8192 }, dependency_ids: [] }] })}</CHISEL_PLAN>`;

const branch = (plan: string) => [
  { type: "message", message: { role: "assistant", usage: { totalTokens: 5000 }, content: [
    { type: "text", text: plan },
    { type: "toolCall", id: "call_root", name: "terminal", arguments: { command: "true" } },
  ] } },
];

const run = async (scope: string, plan: string) => {
  process.env.HARNESSMM_TOOL_SCOPE = scope;
  const { api, tools } = createFakePi();
  harnessmm(api);
  const ctx = createFakeCtx(branch(plan));
  const result: any = await (tools.get("terminal")).execute("call_root", { command: "true" }, undefined, undefined, ctx);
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
```

- [ ] **Step 3: Run it to verify it fails**

Run: `node --test tests/extension-scope.test.ts`
Expected: FAIL — `ctx.executed` is empty under `curated` (the bank is parsed only against `terminal`).

- [ ] **Step 4: Implement the scope in `extensions/harnessmm.ts`**

Add `const scope = parseToolScope(process.env.HARNESSMM_TOOL_SCOPE);`. Replace the fixed `[tool]` contract with

```ts
const scopeContracts = (): ToolContract[] => {
  if (scope === "reference") return [tool];
  return allowedToolNames(scope, pi.getActiveTools()).map(name => (name === "terminal" ? tool : { name, parameters: { type: "object" } }));
};
```

and pass `scopeContracts()` to `parseBank`. Replace the successor dispatch `callNative(ctx, args, signal)` with a generic action run through `ctx.executeTool(decision.call.name, args, { signal })` and `normalizeReceipt(decision.call.name, { isError: outcome.isError, content: outcome.result.content })`. Add the allowed tool names to `promptGuidelines`.

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/extension-scope.test.ts` then `npm test`
Expected: PASS, whole suite green.

- [ ] **Step 6: Commit**

```bash
git add extensions/harnessmm.ts tests/support/fake-pi.ts tests/fake-pi.test.ts tests/extension-scope.test.ts
git commit -m "feat: dispatch bank successors across the configured tool scope"
```

---

### Task 5: Non-terminal safety and reference preservation

**Files:**
- Test: `tests/extension-scope-safety.test.ts`

**Interfaces:**
- Consumes: the Task 4 implementation and harness.

- [ ] **Step 1: Write the failing tests**

Assert: (a) under `curated`, a bank naming `mcp__x` is an invalid bank and `ctx.executed` stays empty; (b) under `curated`, a `read` successor whose `ctx.executeTool` returns `isError: true` yields `return_code` 1, breaks the chain, and records no certificate for it; (c) under `reference`, a `terminal`-only bank with a holding guard still dispatches and certifies (behavior preserved).

- [ ] **Step 2: Run to verify they fail** (the out-of-scope and unreadable cases)

Run: `node --test tests/extension-scope-safety.test.ts`

- [ ] **Step 3: Implement**

If the guard already rejects out-of-scope tools (Task 4's contracts), (a) passes. For (b), ensure the normalized receipt's `return_code` drives the loop's `if (receipt.return_code !== 0) break;`. For (c), the reference path is unchanged.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test tests/extension-scope-safety.test.ts` then `npm test`

- [ ] **Step 5: Commit**

```bash
git add tests/extension-scope-safety.test.ts
git commit -m "test: pin reference preservation and non-terminal safety"
```

---

### Task 6: Document the scope knob

**Files:** `README.md`, `README.ko.md`, `CHANGELOG.md`

- [ ] **Step 1:** In `## Configuration`, state that `HARNESSMM_TOOL_SCOPE` accepts `reference` (default), `curated`, and `any`; that it limits which tools a bank's **successors** may name; that the root stays `terminal`; and that `reference` is the default because `curated` is not yet measured against the bar. Remove the tool scope from the "not yet implemented" list; leave the other planned items.

- [ ] **Step 2:** Add a `## [0.2.0]` changelog entry: configurable successor tool scope, default `reference`; receipt normalization.

- [ ] **Step 3:** Run `npm test` and commit.

```bash
git add README.md README.ko.md CHANGELOG.md
git commit -m "docs: document HARNESSMM_TOOL_SCOPE"
```

---

## Self-Review

- **Spec coverage:** covers the spec's successor scope, receipt normalization, and the pi constraint on roots. The measurement gate is Phase 1b.
- **Step scan:** each step is one action with a checkable result.
- **Type/name consistency:** `parseToolScope`, `allowedToolNames`, `CURATED_TOOL_NAMES`, `normalizeReceipt`, `createFakePi`, `createFakeCtx`, `scopeContracts` are used with the same names across tasks.
- **Review Focus:** all five lines have an owning task and a test.
- **Proportion:** the plan pins names, signatures, and defaults; the implementer writes the bodies.
