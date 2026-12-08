# pi-harnessmm (extended fork) — Design

- Date: 2026-12-08
- Status: proposed (awaiting approval)
- Repo: https://github.com/giljae/pi-harnessmm

## Intent and why

HarnessMM ([arXiv 2610.32813](https://arxiv.org/abs/2610.32813)) reduces the tokens an
agent harness spends on a task while preserving task performance. It models the harness as
an Executable Decision Graph, reuses decisions the slow actor already resolved
(Guarded Decision Reuse, GDR), and certifies the model callbacks that did not happen
(Certified Callback Substitution, CCS).

Upstream ([microsoft/HarnessMinusMinus](https://github.com/microsoft/HarnessMinusMinus))
already ships a faithful pi port at `pi-harnessmm/` (authored by jlon). It registers a
`terminal` tool, parses a `<CHISEL_PLAN>` bank, admits and executes eligible successors
inside one root call, and certifies each bypassed callback. Its quality is real and
verifiable: 46 tests and 115 upstream parity comparisons pass, and `tsc --noEmit` is clean.

The author of this repo wants to (a) use it, and (b) let others use it through the
[pi.dev gallery](https://pi.dev/packages). A plain republish of the upstream package would
take the name jlon chose in its `package.json` and add no value. So this project is an
independent, clearly attributed fork that keeps upstream's contracts and parity guarantees
and adds the layers the port deliberately omitted.

## Goals

- Start from the upstream mechanism and keep it sound: authoring instruction text, selector
  prompts, bank contract, guard semantics, admission arithmetic, certificate schema. The
  upstream parity suite stays green as the regression baseline. See
  [Fidelity to the original](#fidelity-to-the-original) for what is identical, what is an
  adapter equivalent, and what is a recorded deviation.
- Add the omitted layers:
  1. Generalize decision reuse from the single `terminal` tool to any active pi tool.
  2. Retain a bank across turns (upstream v5 persistence).
  3. Structured/streamed authoring, including policy v10 `chisel_plan` in tool arguments.
  4. Probability-based selector through pi decision models, replacing the
     "valid label or abstain" check.
- Package as a pi package (`pi-package` keyword, `pi.extensions` manifest) and publish to
  npm so it appears in the pi.dev gallery.

## Non-goals

- Changing model weights, or shipping the upstream RSI training pipeline.
- Porting DeepSeek/Codex host adapters literally; we adapt their capability to pi's host,
  not their provider code.
- Bit-identical reproduction where pi does not expose the primitive. Each such case is
  documented rather than hidden.

## Anti-goals

- Widening the host's permissions or action space. The controller never grants a capability
  the session did not already have.
- Letting a guard read a receipt field that may be absent.
- Silent divergence from upstream contracts.
- Claiming token savings the certificate ledger cannot substantiate.

## Constraints

- pi >= 1.4.0 extension API; Node >= 22.
- Apache-2.0. Keep the upstream `LICENSE` and add a `NOTICE` attributing jlon and the
  Microsoft / Tsinghua HarnessMM authors.
- Do not claim the upstream package's bare npm name without coordination (see Open
  decisions).

## Approaches considered

- **A. Republish upstream as-is.** Fastest, but takes jlon's intended name and adds nothing.
  Rejected.
- **B. Independent, attributed fork that keeps upstream contracts and adds the omitted
  layers.** Chosen: gives the author ownership and a reason to exist, and keeps the verified
  mechanism.
- **C. Improve upstream by pull request only.** Best for the ecosystem, but the author would
  not own or distribute the package. Recommended as a courtesy in parallel, not as the
  deliverable.

No approach that breaks the upstream contracts was kept: the parity suite is the reason the
port is trustworthy, and a rewrite would forfeit that.

## Fidelity to the original

"Original" here means the HarnessMM reference implementation in
`integrations/deepseek_harness/*.mjs`, not the pi port, which is itself a partial port.
Fidelity is the fork's proof-point, not a straitjacket. Two things are fixed and one is not:

- **Fixed — soundness.** No certificate without a real native receipt; no guard reads an
  absent field; no permission widening; no savings claim the ledger cannot substantiate.
- **Fixed — the bar.** On the benchmark harness, complete-task tokens must be no higher and
  task success no lower than the reference on the same tasks. Beating it is the goal, not a
  risk.
- **Not fixed — fidelity.** Reference behavior is the default starting point and the parity
  suite is a regression baseline, but where a pi-native change measures better against the
  bar, the fork adopts it and records the deviation. A `reference` mode reproduces the
  reference exactly, for reproducing the paper's numbers.

| Mechanism | Reference | Existing pi port | This fork (default) | Verdict |
| --- | --- | --- | --- | --- |
| Authoring instruction text | per-version text | byte-identical | byte-identical | identical |
| Selector prompt text | `CHOICE_SYSTEM` / `SELECTOR_SYSTEM` | byte-identical | byte-identical | identical |
| Bank contract (`<CHISEL_PLAN>`, node shape) | `parseBank` | ported, parity-tested | same | identical |
| Guard semantics | `localGuard`, `receiptGuard` | ported, 115 parity | same | identical |
| Admission arithmetic | `deterministicAdmission`, `admit` | ported, parity | same | identical |
| Certificate schema | `certified-native-substitution/v1` | ported | same | identical |
| Bank removal from slow context | `compactSession` + projection | `context` hook | same | identical |
| **Selector execution** | same-model 1-token logprobs | single-token shape check | fidelity-ordered | **deviation** |
| **Authoring form v10** | `chisel_plan` in tool args | not parsed (port gap) | parsed | port gap restored |
| **Cross-turn retention (v5)** | `PersistentBank` | bank lasts the root call | added, opt-in | port gap restored |
| Streaming / metering | wraps the model stream | reads the final message | `message_end` usage | adapter-equivalent |
| **Tool scope** | v8/10 terminal-only | terminal-only | terminal by default, wider opt-in | opt-in extension |
| Trigger point | model stream boundary | inside the `terminal` tool | same as port by default | adapter-equivalent |

The table marks what starts identical, what is an adapter equivalent, and what differs from
the start. None of the differences has to be eliminated; each is judged by the bar above, and
the certificate ledger records which path ran.

## Architecture

The controller stays host-neutral: it decides, the host executes, and it records. Only the
adapter changes.

Contract layer (kept, parity-tested): `src/policy.ts`, `src/guard.ts`, `src/admission.ts`,
`src/bank.ts`, and the controller's decision and certificate logic.

New / refactored host-adapter layer:

1. **Receipt normalization.** The adapter maps each pi tool result to a canonical receipt
   `{ return_code, stdout, stderr }` so the existing guard vocabulary works for any tool.
   The `terminal` tool keeps its exact shape. Structured tool results are serialized to JSON
   into `stdout` so `json_equals` still applies.

2. **Trigger point.** For the default `terminal` scope the trigger is unchanged: orchestration
   stays inside the `terminal` tool, exactly as the port has it. Scopes beyond `terminal` move
   it into host hooks:
   - `tool_call` (pre-execution): capture the bank for the turn; for v10, extract
     `chisel_plan` from the tool arguments and strip it before the tool runs.
   - `tool_result` (post-execution): if the completed call is a bank root, run the successor
     loop through `ctx.executeTool`, certify each substitution, and append successor receipts
     to the result the model sees. An `AsyncLocalStorage` flag prevents re-orchestrating
     nested calls.

   The contract's "exactly one bank, exactly one root" rule is enforced at the hook: if a
   turn's assistant message contains more than one tool call, no bank is admitted and control
   stays with the model. Keeping `terminal` is deliberate; it is the receipt shape the parity
   suite pins, so it is not replaced.

3. **Bank store.** Session-scoped storage (custom session entries plus an in-memory index)
   so an authored bank survives compaction and can be reused on a later turn until a slow
   call consumes it.

4. **Selector, fidelity-ordered.** Choose the closest available path to the reference's
   same-model one-token logprobs, and record which was used:
   1. **Same-model next-token probabilities.** When the session model is served by a llama.cpp
      router, `classify()` reads them directly; a same-model custom-provider classifier does
      the same for providers that expose `logprobs`. This is the reference behavior.
   2. **Decision-model probabilities** through `ctx.modelRegistry.classify()` over the eligible
      labels, using the returned confidence for admit-or-abstain. An approximation: the
      selector model may differ from the session model.
   3. **Single-token session-model completion** with a shape check (the port's current
      behavior).

5. **Stream / metering.** Use `message_end` / `turn_end` usage for token accounting instead of
   re-deriving it from the authoring message.

Kept as-is: the `before_agent_start` prompt section (stable cached prefix), the `context` hook
that strips the bank from the slow context, and the `/harnessmm` ledger command.

## Phases

- **Phase 0 — Bootstrap.** Import upstream `pi-harnessmm` into this repo, keep parity and tests
  green, add packaging (`package.json` with `pi-package` + `pi` manifest, `CHANGELOG`), CI, and
  `NOTICE`. This is the publishable faithful baseline.
- **Phase 1 — Any-tool reuse (#3).** Receipt normalization, hook-based trigger, generalized
  bank tool validation.
- **Phase 2 — Cross-turn retention (#1).** Bank store and reuse semantics.
- **Phase 3 — Streaming / structured authoring (#2).** v10 `chisel_plan`, message-level
  metering.
- **Phase 4 — Decision-model selector (#4).** `classify()` path, fallback, confidence
  threshold.

Each phase ends green: upstream parity tests plus new tests for that phase.

## How "same quality and performance" is verified

- The bar is **at least** the reference, not equal to it: on a fixed task set, complete-task
  tokens must be no higher and task success no lower than the reference on the same tasks.
- The upstream parity suite stays green. It is the regression baseline and the source of the
  `reference` mode, not a constraint on improvements.
- New unit and integration tests per feature.
- An end-to-end token-accounting harness reporting complete-task tokens and success through
  the certificate ledger, so every claim is evidence rather than assertion. Any adopted
  deviation is measured here before it becomes a default.

## Decisions

1. **Tool scope is a policy knob, default `curated`.** The mechanism is the same across
   scopes; only the allow-list and the receipt normalizer change. `HARNESSMM_TOOL_SCOPE`
   selects:
   - **Default `curated`.** `terminal` plus the inspect, read, build and mutate tools the
     upstream `actionType` allow-list already recognises; high-risk commands are refused.
     Wider coverage than `terminal` alone, under the same risk rules, so it should clear the
     bar with more savings.
   - **`reference`.** A bank may name only `terminal`, exactly as the reference's v8/v10
     `actionType` and the port require. Used to reproduce the reference exactly.
   - **`any`.** Any active tool, including MCP and custom tools, through a generic receipt
     normalizer.

   A bank grants no new capability (the model could already call the tool), but an admitted
   successor runs *without* a fresh reasoning step, so a guard that holds on a stale receipt can
   auto-execute an irreversible action. `curated` and `reference` bound that risk; `any` needs
   per-tool risk classification. The harness measures `curated` against `reference`; if it does
   not clear the bar, `reference` becomes the default.
2. **npm name: `@giljae/pi-harnessmm`.** The bare `pi-harnessmm` name stays available for
   upstream. The repo and extension name stay `pi-harnessmm`.
3. **Selector default** (delegated, recorded). Decision-model classifier with a session-model
   fallback. This means the selector model may differ from the session model.

## README requirements

The package README is a first-class deliverable, not an afterthought. It must be detailed,
fact-based, and easy to understand, and it must cover:

1. **What this extension does and why.** The HarnessMM mechanism — guarded decision reuse and
   certified callback substitution — in plain language, with the compile-then-test example, and
   what a user gets: fewer model round trips at no loss of task success.
2. **How it differs from the HarnessMM reference implementation.** The fidelity matrix in user
   terms: what is reproduced, what is a pi adapter equivalent, what is a recorded deviation, and
   the `reference` mode.
3. **How it differs from the existing pi port (`pi-harnessmm` by jlon).** What this fork adds:
   cross-turn bank retention, v10 `chisel_plan` authoring, the decision-model selector, and the
   configurable tool scope — plus packaging, CI, and ongoing maintenance.
4. **Install and configuration.** `pi install`, the environment variables (`HARNESSMM_POLICY`,
   `HARNESSMM_TRAIN_PRIORS`, and later `HARNESSMM_TOOL_SCOPE`), and the certificate ledger.
5. **Usage and worked examples.** How it works in practice: the model authors the bank
   automatically, there is no special command, and control returns to the model on exhaustion, an
   unreadable guard, a native error, or abstention. Include at least: a commented `<CHISEL_PLAN>`
   bank, a session transcript showing a chain run and its certificate, and a configuration
   example. Each example must be runnable or copy-pasteable and explained in plain language.
6. **Safety and attribution.** The safety rules, Apache-2.0, and the NOTICE.
7. **Bilingual.** English is the default (`README.md`); a full Korean translation lives in
   `README.ko.md`. Each links to the other at the top. Both carry the same sections and the same
   facts; no claim appears in one language only.

Fact-based rule: every number, claim, or comparison must be traceable to the test suite or the
token-accounting harness. No unmeasured token-savings figures.

The README is written in Phase 0 to describe what actually ships there, and updated in each later
phase that changes a claim in it.

## What is left to the builder

- The canonical receipt shape for each built-in tool in the chosen scope, and a per-tool risk
  classification for the opt-in `any` scope.
- The exact session-entry schema for the bank store and its projection.
- How a retained bank re-binds to a later turn's root call, without re-running a call whose
  receipt a guard already consumed and without repeating the root command.
- The classifier label / `criteria` mapping and the confidence threshold.
- CI and npm publish workflow details.
