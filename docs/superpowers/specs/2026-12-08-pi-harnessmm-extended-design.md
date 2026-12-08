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

- Preserve the upstream mechanism exactly where the contract demands it: authoring
  instruction text, selector prompts, bank contract, guard semantics, admission arithmetic,
  certificate schema. The upstream parity tests stay green and remain the definition of
  "same quality".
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

2. **Trigger point for any tool.** Move orchestration out of the `terminal` tool body into
   host hooks:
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

4. **Selector.** Primary path: `ctx.modelRegistry.classify()` with a decision model, using a
   `choice` question over the eligible labels and the returned probabilities / confidence for
   admit-or-abstain. Falls back to the current single-token session-model completion. When the
   session model is served by a llama.cpp router, the classifier path yields same-model
   next-token probabilities.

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

- The upstream parity suite stays green (byte-identical policy text; differential
  guard/admission comparisons).
- New unit and integration tests per feature.
- An end-to-end token-accounting harness: a fixed task set run with the bank on and off,
  reporting complete-task tokens and success through the certificate ledger, so token claims
  are evidence rather than assertion.

## Decisions

1. **Tool scope is a policy knob, not an architectural fork.** The mechanism is the same for
   both options; the choice is only an allow-list plus a receipt-normalizer. The extension
   implements the generic path and ships with a default scope:
   - **Default `curated`.** Inspect and read tools plus the build and mutate tools the upstream
     `actionType` allow-list already recognises; high-risk commands are refused. MCP and
     arbitrary custom tools stay out. Mirrors upstream's safety posture.
   - **Opt-in `any`.** `HARNESSMM_TOOL_SCOPE=any` lets a bank name any active tool, including
     MCP and custom tools, through a generic receipt normalizer.

   Why default to `curated`: a bank grants no new capability (the model could already call the
   tool), but an admitted successor runs *without* a fresh reasoning step, so a guard that holds
   on a stale receipt can auto-execute an irreversible action. `curated` bounds that risk to
   file and shell semantics; `any` widens it and needs per-tool risk classification.
2. **npm name: `@giljae/pi-harnessmm`.** The bare `pi-harnessmm` name stays available for
   upstream. The repo and extension name stay `pi-harnessmm`.
3. **Selector default** (delegated, recorded). Decision-model classifier with a session-model
   fallback. This means the selector model may differ from the session model.

## What is left to the builder

- The canonical receipt shape for each built-in tool in the chosen scope, and a per-tool risk
  classification for the opt-in `any` scope.
- The exact session-entry schema for the bank store and its projection.
- How a retained bank re-binds to a later turn's root call, without re-running a call whose
  receipt a guard already consumed and without repeating the root command.
- The classifier label / `criteria` mapping and the confidence threshold.
- CI and npm publish workflow details.
