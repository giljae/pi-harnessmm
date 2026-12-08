# pi-harnessmm Phase 3 (v10 Structured Authoring) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make policy version 10 authoring work. v10 puts the bank in the `terminal` tool's arguments as `chisel_plan`; today the port only parses `<CHISEL_PLAN>` text, so a v10 turn silently produces no bank.

**Architecture:** Add `src/authoring.ts`, a pure adapter that moves a v10 `chisel_plan` argument into a synthetic `<CHISEL_PLAN>` text part and strips it from the arguments, so the parity-tested `parseBank` is untouched. The extension registers a `chisel_plan` parameter when the policy version is 10+, runs the adapter before `parseBank`, and strips `chisel_plan` from the assistant tool-call arguments in the slow context.

**Tech Stack:** As Phase 0.

**Spec:** `docs/superpowers/specs/2026-12-08-pi-harnessmm-extended-design.md`

## Scope

v10 authoring only. The reference's model-stream wiring and the llama.cpp logprob selector stay out of scope. Default tool scope stays `reference`; no token-saving claim.

## Global Constraints

- pi >= 1.4.0; Node >= 22.19; Apache-2.0; naming and attribution unchanged.
- `src/bank.ts` and `parseBank` stay parity-identical: the v10 adapter lives in the extension layer.
- The frozen `Policy` and `validateCotJev` must not gain keys.
- The parity suite and all existing tests stay green.
- No unmeasured token-savings claims.

## Review Focus

1. **A v10 turn with no `chisel_plan`.** Expect no bank and a normal root run, not an error. → Task 2.
2. **`chisel_plan` reaches the shell command.** Expect it stripped before the root executes. → Task 3.
3. **A v10 bank that violates the contract.** Expect `BankContractError` handling (invalid-bank), not a crash. → Task 3.
4. **The v6 path changes.** Expect a `<CHISEL_PLAN>` text bank to parse exactly as before. → Tasks 1 and 3.
5. **The slow context keeps the plan.** Expect `chisel_plan` removed from the tool-call arguments. → Task 2.

---

### Task 1: v10 authoring adapter

**Files:**
- Create: `src/authoring.ts`
- Test: `tests/authoring.test.ts`

**Interfaces:**
- Consumes: `AuthoringMessage` from `src/bank.ts`.
- Produces: `withChiselPlan(message: AuthoringMessage | null, policyVersion: number): AuthoringMessage | null`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/authoring.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { withChiselPlan } from "../src/authoring.ts";

const message = (args: object) => ({
  role: "assistant" as const,
  content: [{ type: "tool-call" as const, id: "c1", name: "terminal", arguments: JSON.stringify(args) }],
});

test("a v10 chisel_plan becomes a text bank and leaves the arguments", () => {
  const out = withChiselPlan(message({ command: "make", chisel_plan: [{ candidate_id: "A" }] }), 10);
  const call = out!.content.find(p => p.type === "tool-call") as { arguments: string };
  assert.deepEqual(JSON.parse(call.arguments), { command: "make" });
  assert.ok(out!.content.some(p => p.type === "text" && p.text.includes(`{"candidates":[{"candidate_id":"A"}]}`)));
});

test("a v10 message with no chisel_plan is unchanged", () => {
  const input = message({ command: "make" });
  assert.deepEqual(withChiselPlan(input, 10), input);
});

test("a v6 message is unchanged", () => {
  const input = message({ command: "make", chisel_plan: [] });
  assert.deepEqual(withChiselPlan(input, 6), input);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/authoring.test.ts`
Expected: FAIL — cannot find module `../src/authoring.ts`.

- [ ] **Step 3: Implement `src/authoring.ts`**

When `policyVersion >= 10` and the message has exactly one `tool-call` whose parsed arguments are an object with an array `chisel_plan`, return a copy with that `chisel_plan` removed from the re-serialized arguments and a `{ type: "text", text: '<CHISEL_PLAN>{"candidates":' + JSON.stringify(chisel_plan) + "}</CHISEL_PLAN>" }` part appended. Otherwise return the input unchanged.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/authoring.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/authoring.ts tests/authoring.test.ts
git commit -m "feat: adapt v10 chisel_plan authoring into a text bank"
```

---

### Task 2: Wire v10 authoring into the extension

**Files:**
- Modify: `extensions/harnessmm.ts`
- Modify: `src/pi-messages.ts` (strip `chisel_plan` from tool-call arguments)
- Test: `tests/pi-messages.test.ts` (extend) and `tests/extension-v10.test.ts` (new)

**Interfaces:**
- Consumes: `withChiselPlan` (Task 1).
- Produces: a `terminal` tool that accepts and consumes `chisel_plan` under v10; a `compactMessages` that removes it.

- [ ] **Step 1: Write the failing tests**

Extend `tests/pi-messages.test.ts`: an assistant message whose tool-call arguments contain `chisel_plan` is rewritten without it (reasoning and the tool call preserved). New `tests/extension-v10.test.ts`: with `HARNESSMM_POLICY` version 10 and a `chisel_plan` array in the root arguments, the successor runs and the arguments the shell command sees exclude `chisel_plan`.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/pi-messages.test.ts tests/extension-v10.test.ts`

- [ ] **Step 3: Implement**

In `extensions/harnessmm.ts`: build `TERMINAL_PARAMETERS` with an optional `chisel_plan` array when `policy.version >= 10`; change `const authoring = toAuthoringMessage(messages.at(-1))` to `withChiselPlan(toAuthoringMessage(messages.at(-1)), policy.version)`; strip `chisel_plan` from `params` before `runTerminal`. In `src/pi-messages.ts`: in `compactMessages`, also remove a `chisel_plan` key from assistant `toolCall` arguments and count it as a replacement.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test tests/pi-messages.test.ts tests/extension-v10.test.ts` then `npm test`

- [ ] **Step 5: Commit**

```bash
git add extensions/harnessmm.ts src/pi-messages.ts tests/pi-messages.test.ts tests/extension-v10.test.ts
git commit -m "feat: parse and strip v10 chisel_plan authoring"
```

---

### Task 3: v10 safety and v6 preservation

**Files:**
- Test: `tests/extension-v10-safety.test.ts`

- [ ] **Step 1: Write the tests**

Assert: (a) a v10 turn with no `chisel_plan` runs the root and substitutes nothing; (b) a v10 `chisel_plan` that violates the contract (e.g. a candidate naming an unregistered tool) yields an invalid bank, not a throw; (c) a v6 text bank still substitutes (behavior preserved).

- [ ] **Step 2: Run to verify they fail** (if the behavior is not yet handled)

Run: `node --test tests/extension-v10-safety.test.ts`

- [ ] **Step 3: Implement** any handling the tests expose.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test tests/extension-v10-safety.test.ts` then `npm test`

- [ ] **Step 5: Commit**

```bash
git add tests/extension-v10-safety.test.ts
git commit -m "test: v10 authoring safety and v6 preservation"
```

---

### Task 4: Document v10 authoring

**Files:** `README.md`, `README.ko.md`, `CHANGELOG.md`

- [ ] **Step 1:** In the fidelity table, change the v10 row's "not yet parsed" to "parsed"; remove it from the "Planned" list; add a `## Configuration` sentence that with policy version 10+ the bank goes in `chisel_plan` inside the terminal arguments.
- [ ] **Step 2:** Add a `## [0.4.0]` changelog entry and bump `package.json` to `0.4.0`.
- [ ] **Step 3:** Run `npm install && npm test` and commit.

```bash
git add README.md README.ko.md CHANGELOG.md package.json package-lock.json
git commit -m "docs: document v10 chisel_plan authoring"
```

---

## Self-Review

- **Spec coverage:** implements the spec's v10 authoring item under the trigger/architecture constraints (root stays `terminal`).
- **Step scan:** each step is one action with a checkable result.
- **Type/name consistency:** `withChiselPlan`, `chisel_plan` are used with the same names across tasks.
- **Review Focus:** all five lines have an owning task and a test.
- **Proportion:** the plan pins names and the adapter rule; the implementer writes the bodies.
