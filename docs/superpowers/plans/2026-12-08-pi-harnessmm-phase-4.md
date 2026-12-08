# pi-harnessmm Phase 4 (Probability-based Selector) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Choose among eligible bank candidates with a pi decision model's probability distribution, falling back to the session-model single-token check, and record which path ran.

**Architecture:** The controller stays host-neutral; the extension supplies its `select` function. That selector first asks a decision model (`ctx.modelRegistry.classify()`) a `choice` question over the eligible labels and uses the returned probabilities/confidence to commit or abstain; when no decision model is available it falls back to the existing one-token session-model completion. The spec's fidelity order is same-model logprobs → decision-model probabilities → single-token shape check; this plan implements the middle tier.

**Tech Stack:** As Phase 0 — TypeScript (NodeNext, type stripping), Node's built-in test runner, the pi extension API, npm.

**Spec:** `docs/superpowers/specs/2026-12-08-pi-harnessmm-extended-design.md`

## Scope

Provider-independent selection logic and its tests. A real same-model logprob path (llama.cpp) is out of scope. The default tool scope stays `reference`; this plan does not claim a token saving.

## Global Constraints

- pi >= 1.4.0; Node >= 22.19; Apache-2.0; naming and attribution unchanged.
- The frozen `Policy` and `validateCotJev` must not gain keys.
- The selector may only ever return a label it was given, or abstain (`?`).
- The parity suite and all existing tests stay green.
- No unmeasured token-savings claims.

## Review Focus

The five input classes or failure modes most likely to bite a user of this change. Each gets a test in the owning task.

1. **A classifier returns a label that is not eligible.** Expect abstention, never a commit. → Task 3.
2. **No decision model is configured.** Expect the fallback path with unchanged behavior. → Tasks 2 and 3.
3. **Low confidence.** Expect abstention when confidence is below the threshold. → Tasks 1 and 3.
4. **The classifier errors or is aborted.** Expect the fallback path, not a crash. → Task 3.
5. **The chosen path is invisible.** Expect the ledger to record which selector path ran. → Task 2.

---

### Task 1: Selector decision logic

**Files:**
- Create: `src/selector.ts`
- Test: `tests/selector.test.ts`

**Interfaces:**
- Produces: `type SelectorPath = "classifier" | "token"`; `interface ClassifierAnswer { choice: string; probabilities: Record<string, number>; confidence: number }`; `decideFromClassifier(answer: ClassifierAnswer, labels: string[], minConfidence: number): { label: string; path: "classifier" } | { label: "?"; path: "classifier"; reason: string }`; `SELECTOR_MIN_CONFIDENCE = 0.5`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/selector.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideFromClassifier } from "../src/selector.ts";

const answer = (choice: string, confidence: number) => ({ choice, probabilities: { [choice]: confidence }, confidence });

test("a confident eligible choice commits", () => {
  assert.deepEqual(decideFromClassifier(answer("A", 0.9), ["A", "B"], 0.5), { label: "A", path: "classifier" });
});

test("a choice that is not eligible abstains", () => {
  assert.equal(decideFromClassifier(answer("C", 0.9), ["A", "B"], 0.5).label, "?");
});

test("a low-confidence choice abstains", () => {
  assert.equal(decideFromClassifier(answer("A", 0.4), ["A", "B"], 0.5).label, "?");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/selector.test.ts`
Expected: FAIL — cannot find module `../src/selector.ts`.

- [ ] **Step 3: Implement `src/selector.ts`**

`decideFromClassifier` returns `{ label, path: "classifier" }` when `labels.includes(answer.choice)` and `answer.confidence >= minConfidence`; otherwise `{ label: "?", path: "classifier", reason }` where reason is `"not_eligible"` or `"low_confidence"`. Export `SELECTOR_MIN_CONFIDENCE = 0.5`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/selector.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/selector.ts tests/selector.test.ts
git commit -m "feat: probability-based selector decision logic"
```

---

### Task 2: Classifier selector in the extension

**Files:**
- Modify: `extensions/harnessmm.ts`
- Modify: `tests/support/fake-pi.ts` (add `modelRegistry.classify` + `findOfType`)
- Test: `tests/extension-selector.test.ts`

**Interfaces:**
- Consumes: `decideFromClassifier`, `SELECTOR_MIN_CONFIDENCE` (Task 1).
- Produces: a `select` that tries the classifier path then the token path, records a `jev/selector-path` ledger event, and is wired into the controller.

- [ ] **Step 1: Extend the fake harness**

Add to the fake context a `modelRegistry.classify` returning a configurable `ClassifierResult`, a `modelRegistry.findOfType("classifier", ...)` returning a configurable model or undefined, and keep `complete`. Options: `classifier?: { choice: string; confidence: number }`, `classifierModel?: unknown`.

- [ ] **Step 2: Write the failing test**

Assert: with a classifier returning `{ choice: "B", confidence: 0.9 }` and two eligible candidates, the extension commits `B` (the dispatched tool is B's); with no classifier model, the token path runs (the fake `complete` reply selects a label); the ledger records `jev/selector-path` with the path used.

- [ ] **Step 3: Run it to verify it fails**

Run: `node --test tests/extension-selector.test.ts`

- [ ] **Step 4: Implement**

Replace `selectLabel(...)` at the controller call site with an async `select(input)` that: if a classifier model exists (`ctx.modelRegistry.findOfType("classifier", "typesafe", "jev-latest")` or the first available), calls `ctx.modelRegistry.classify(model, { state: input.state, questions: { next: { type: "choice", instructions: SELECTOR_SYSTEM, criteria } } })`, maps the answer with `decideFromClassifier`, and records the path; otherwise falls back to the existing single-token `complete` and records `path: "token"`.

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/extension-selector.test.ts` then `npm test`

- [ ] **Step 6: Commit**

```bash
git add extensions/harnessmm.ts tests/support/fake-pi.ts tests/extension-selector.test.ts
git commit -m "feat: select via a decision model with a token fallback"
```

---

### Task 3: Selector safety

**Files:**
- Test: `tests/extension-selector-safety.test.ts`

- [ ] **Step 1: Write the tests**

Assert: (a) a classifier whose `choice` is not eligible abstains and returns control to the model; (b) a classifier with `stopReason: "error"` falls back to the token path; (c) low confidence abstains.

- [ ] **Step 2: Run to verify they fail** (the error path in particular)

Run: `node --test tests/extension-selector-safety.test.ts`

- [ ] **Step 3: Implement** the error/last-resort handling and the confidence threshold.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test tests/extension-selector-safety.test.ts` then `npm test`

- [ ] **Step 5: Commit**

```bash
git add extensions/harnessmm.ts tests/extension-selector-safety.test.ts
git commit -m "test: selector abstention, error fallback and low confidence"
```

---

### Task 4: Document the selector

**Files:** `README.md`, `README.ko.md`, `CHANGELOG.md`

- [ ] **Step 1:** Update the fidelity table's selector row to note the decision-model path, and add a `## Configuration` note that a decision model is used when available, with the token path as fallback. State that same-model logprobs remain unavailable.
- [ ] **Step 2:** Add a `## [0.3.0]` changelog entry.
- [ ] **Step 3:** Run `npm test` and commit.

```bash
git add README.md README.ko.md CHANGELOG.md
git commit -m "docs: document the decision-model selector"
```

---

## Self-Review

- **Spec coverage:** implements the spec's middle selector tier; the llama.cpp same-model tier stays out of scope.
- **Step scan:** each step is one action with a checkable result.
- **Type/name consistency:** `decideFromClassifier`, `SELECTOR_MIN_CONFIDENCE`, `SelectorPath`, `jev/selector-path` are used with the same names across tasks.
- **Review Focus:** all five lines have an owning task and a test.
- **Proportion:** the plan pins names, signatures, and the decision rule; the implementer writes the bodies.
