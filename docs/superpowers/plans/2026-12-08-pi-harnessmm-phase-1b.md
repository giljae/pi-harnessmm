# pi-harnessmm Phase 1b (Measurement) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the successor tool scope a reproducible measurement of complete-task tokens and success, so the `curated` default can be decided on evidence instead of assumption.

**Architecture:** `src/measure.ts` holds the pure parts — parse pi's JSON event stream for assistant usage, and build the argv/env for one run. `scripts/measure.mjs` runs `pi --mode json` once per task and scope (`reference` vs `curated`), scores each run, and writes a table and a JSON summary. `docs/MEASUREMENT.md` documents the run and the decision rule. The default stays `reference` until a real run clears the bar.

**Tech Stack:** As Phase 0.

**Spec:** `docs/superpowers/specs/2026-12-08-pi-harnessmm-extended-design.md`

## Scope

Measurement only; no mechanism change. No README claim of a measured saving until this produces one. The deterministic accounting is not a substitute for the real run and does not flip the default by itself.

## Global Constraints

- pi >= 1.4.0; Node >= 22.19; Apache-2.0; naming and attribution unchanged.
- `scripts/measure.mjs` is opt-in and never runs in CI (it needs a provider).
- Default tool scope stays `reference`.
- The parity suite and all existing tests stay green.
- Every number the README reports must come from this harness.

## Review Focus

1. **A run fails or is aborted.** Expect the row to record the failure, not drop the task. → Task 1.
2. **A provider reports no usage.** Expect tokens recorded as absent, not as 0 silently. → Task 1.
3. **The measured task set is not reproducible.** Expect the tasks file to fix prompt, workdir and scorer. → Task 2.
4. **The default flips without evidence.** Expect the docs to state the decision rule and the plan to keep `reference`. → Task 3.
5. **A measured saving is overclaimed.** Expect the README to cite the harness output, nothing else. → Task 3.

---

### Task 1: Measurement arithmetic

**Files:**
- Create: `src/measure.ts`
- Test: `tests/measure.test.ts`

**Interfaces:**
- Produces: `usageFromJsonl(text: string): { tokens: number | null; assistantMessages: number }`; `piArgs(prompt: string): string[]`; `scopeEnv(scope: string): Record<string, string>`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/measure.test.ts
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
  assert.deepEqual(usageFromJsonl("not json\n" + line({ type: "message_end", message: { role: "assistant", usage: { totalTokens: 5 } } })), { tokens: 5, assistantMessages: 1 });
});

test("argv and env select the scope", () => {
  assert.deepEqual(piArgs("do the thing"), ["--mode", "json", "--print", "--no-session", "do the thing"]);
  assert.deepEqual(scopeEnv("curated"), { HARNESSMM_TOOL_SCOPE: "curated" });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/measure.test.ts`
Expected: FAIL — cannot find module `../src/measure.ts`.

- [ ] **Step 3: Implement `src/measure.ts`**

`usageFromJsonl` splits on `\n`, `JSON.parse`s each non-empty line, and for each `type === "message_end"` with `message.role === "assistant"` adds `message.usage.totalTokens` when it is a finite number. Returns `tokens: null` when no assistant usage was seen, else the sum.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/measure.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/measure.ts tests/measure.test.ts
git commit -m "feat: measurement arithmetic for the accounting harness"
```

---

### Task 2: Measurement runner and docs

**Files:**
- Create: `scripts/measure.mjs`
- Create: `measure/tasks.json`
- Create: `docs/MEASUREMENT.md`

**Interfaces:**
- Consumes: `usageFromJsonl`, `piArgs`, `scopeEnv` (Task 1).

- [ ] **Step 1: Write `measure/tasks.json`**

A small, fixed set. Each task: `{ "id", "prompt", "workdir", "success" }`, where `success` is a shell command run in the workdir after the agent finishes (exit 0 = success).

```json
[
  { "id": "inspect-chain", "prompt": "Print the first line of package.json, then run the test script.", "workdir": ".", "success": "npm test >/dev/null 2>&1" }
]
```

- [ ] **Step 2: Write `scripts/measure.mjs`**

For each task and each scope in `["reference", "curated"]`: spawn `pi` with `piArgs(task.prompt)` plus `-e .` and the `scopeEnv(scope)` in its environment, capture stdout, compute `usageFromJsonl(stdout)`, run `task.success` in `task.workdir`, and record `{ task, scope, tokens, assistantMessages, success, error? }`. Print a table (`task scope tokens success`) and write `measure/results.json`. The script exits non-zero only on a harness failure, never because a scope scored worse.

- [ ] **Step 3: Write `docs/MEASUREMENT.md`**

State: how to run (`node scripts/measure.mjs`), that it needs a configured provider and spends real tokens, the task-set shape, and the **decision rule**: the default flips from `reference` to `curated` only when, on the fixed set, complete-task tokens are no higher and task success no lower across the set. Until then the default stays `reference` and the README claims no measured saving.

- [ ] **Step 4: Smoke-test the runner without a provider**

Run: `node scripts/measure.mjs --dry-run`
Expected: prints the planned (task, scope) rows and exits 0 without spawning `pi`.

Implement a `--dry-run` flag that skips the spawn and prints the plan.

- [ ] **Step 5: Commit**

```bash
git add scripts/measure.mjs measure/tasks.json docs/MEASUREMENT.md
git commit -m "feat: opt-in token/success measurement harness"
```

---

### Task 3: Record the measurement state

**Files:** `README.md`, `README.ko.md`, `CHANGELOG.md`, `package.json`

- [ ] **Step 1:** In the tool-scope section, link `docs/MEASUREMENT.md` and state that `reference` is the default because `curated` has not been measured; no percentage is quoted.
- [ ] **Step 2:** Add a `## [0.5.0]` changelog entry and bump `package.json` to `0.5.0`.
- [ ] **Step 3:** Run `npm install && npm test` and commit.

```bash
git add README.md README.ko.md CHANGELOG.md package.json package-lock.json
git commit -m "docs: link the measurement harness and its decision rule"
```

---

## Self-Review

- **Spec coverage:** implements the spec's token-accounting harness and its "measured before default" rule; the default is unchanged.
- **Step scan:** each step is one action with a checkable result.
- **Type/name consistency:** `usageFromJsonl`, `piArgs`, `scopeEnv` are used with the same names across tasks.
- **Review Focus:** all five lines have an owning task and a test or a documented check.
- **Proportion:** the plan pins the parsing rule and the decision rule; the implementer writes the runner body.
