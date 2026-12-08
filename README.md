# pi-harnessmm

Fewer model round trips for the same result. A [pi](https://pi.dev) extension.

[한국어](./README.ko.md)

## Purpose

Most of an agent's cost is the model stopping after every tool call to work out what to do
next. This extension lets the model write down the follow-ups it has *already fully worked
out*, so they can run back to back without those extra stops.

A concrete example. You ask pi to "build the project, then run the tests". Usually that is
three model turns: call the build, read the result, call the tests. With pi-harnessmm the
model can say up front, *if the build succeeds, run the tests*. When the build returns
success, the tests run in the same step. Nothing is skipped — one round trip disappears. If
the build fails, the condition does not hold and control goes straight back to the model.

It only ever runs a follow-up the model already fully determined. If a step's arguments
depend on something the model has not seen yet, it is not planned; it waits for the next turn.

The idea comes from **HarnessMM** ([arXiv 2610.32813](https://arxiv.org/abs/2610.32813)), a
research project on cutting an agent's token use without losing task success. This package
brings its mechanism to pi, and keeps its contracts intact (see
[Testing and results](#testing-and-results)).

## Install

Published to npm as `@giljae/pi-harnessmm`:

```bash
pi install npm:@giljae/pi-harnessmm
```

Or try it from a checkout without adding it to your settings:

```bash
pi -e ./
```

Requires **pi >= 1.4.0** and **Node >= 22.19**. The extension registers a `terminal` tool
that runs shell commands and returns `{ return_code, stdout, stderr }`.

## Usage

There is nothing new to learn. Use pi the way you always do. When the model sees several
dependent commands it can already pin down, it writes the plan and makes one `terminal` call;
the follow-ups whose conditions hold run in the same step.

To see what happened in the current session:

```
/harnessmm
```

prints the session ledger — how many plans the model wrote, how many follow-ups ran without a
new model call, and how many were handed back.

You never tell the extension when to plan; the model decides, and it decides nothing when the
follow-ups are not fully known.

## Examples

### 1. A plan the model writes

Before a shell command, the model may put one plan in its message:

```text
<CHISEL_PLAN>{"candidates":[
  {"candidate_id":"A","predecessor_id":"root","tool":"terminal",
   "arguments":{"command":"npm run build"},
   "guard":{"return_code":0},"required_receipt_fields":["return_code"],
   "expected_local_cost":{"selector_upper_tokens":8192},"dependency_ids":[]},
  {"candidate_id":"B","predecessor_id":"A","tool":"terminal",
   "arguments":{"command":"npm test"},
   "guard":{"return_code":0,"stdout_contains":"PASS"},"required_receipt_fields":["return_code","stdout"],
   "expected_local_cost":{"selector_upper_tokens":8192},"dependency_ids":[]}
]}</CHISEL_PLAN>
```

Read it as: "after the root command, if it exited 0, run the build; then if the build exited 0
**and** printed `PASS`, run the tests."

### 2. What you see after a plan runs

The tool result ends with a short report:

```text
harnessmm: completed; 2 substitution(s) certified
root: exit=0
A: exit=0
B: exit=0
callbacks bypassed: 2
complete-task cost: authoring turn 1234 tokens, selector 0 tokens
```

Each automatic run is also recorded as a certificate, so the saving is auditable:

```json
{
  "schema": "certified-native-substitution/v1",
  "candidate_id": "A",
  "bypassed_slow_callback_id": "call_abc:omitted:1",
  "exact_native_tool": "terminal",
  "exact_arguments": { "command": "npm run build" },
  "native_receipt": { "return_code": 0, "stdout": "built", "stderr": null },
  "guard": { "return_code": 0 },
  "slow_requests_at_boundary": 0,
  "valid_substitution": true
}
```

The transcript above is an example of the output shape, not a benchmark result.

### 3. A configuration

Give pi a frozen policy for this shell (the defaults are shown):

```bash
export HARNESSMM_POLICY='{"version":6,"enabled":true,"maximum_candidates":16,"maximum_fast_steps":8,"maximum_public_bytes":65536}'
pi -e ./
```

## What you get

- **Fewer round trips** on work that is already determined, and therefore fewer tokens.
- **Auditable savings.** Every automatic run is a certificate that names the exact command,
  the exact receipt, and the model call it replaced. Nothing is claimed that the ledger cannot
  show.
- **Safe by default.** Guards are plain data — an exit code, a literal line in the output.
  Anything it cannot read is handed back to the model instead of guessed.
- **Reference-tested.** The instruction text, the plan contract, the guards and the admission
  arithmetic are checked against the reference implementation on every run.
- **Bilingual docs**, and a small, readable codebase.

## What to watch out for

The honest limits:

- **A plan always starts with a shell command.** pi gives a tool the ability to run other
  tools only from inside its own execution, so `terminal` is the entry point; a plan cannot
  begin from `read` or `edit`. (Follow-ups may be other tools.) This is a pi API constraint,
  not a choice.
- **The wider tool scope is not a proven win.** `HARNESSMM_TOOL_SCOPE=curated` lets follow-ups
  name `read`, `edit`, `grep` and friends, but our own measurements did not show it reliably
  cheaper, so the default stays `reference` (only `terminal`). See
  [docs/MEASUREMENT.md](./docs/MEASUREMENT.md) and the recorded runs in
  [docs/measurements](./docs/measurements/2026-12-08-tool-scope.md).
- **Policy versions 1–5 are refused.** They use a plan format this port does not execute; the
  extension stops with a clear message instead of failing later.
- **It only helps determined work.** Exploratory steps, where the next action depends on
  reading something you have not seen, cannot be pre-planned and are unaffected.
- **A loose condition can run a follow-up you did not want.** Conditions are the model's
  responsibility. Guarding only on "it exited 0" is fine for a read, dangerous before a
  delete or a deploy.
- **It can add a little overhead.** The model occasionally writes an empty or unused plan; the
  cost is small, and the ledger records it either way.

## Configuration

```bash
# Frozen policy. Validated before use; an invalid value stops the extension.
export HARNESSMM_POLICY='{"version":6,"enabled":true,"maximum_candidates":16,"maximum_fast_steps":8,"maximum_public_bytes":65536}'

# Required by policy versions 8 and 10.
export HARNESSMM_TRAIN_PRIORS=/path/to/priors.json
```

Policy versions and admission:

| Versions | Admission | Notes |
| --- | --- | --- |
| 1–5 | not supported | the extension refuses them; they author a plan shape without node guards |
| 6 (default) | net saving must beat a 1024-token threshold, and a single eligible candidate commits deterministically | no selector request |
| 7 | net saving must beat a 1024-token threshold | selector cost charged as `max(selector_upper_tokens, bytes(state))` |
| 8, 10 | priors-based; a frozen TRAIN category median must exist | fails closed without `HARNESSMM_TRAIN_PRIORS` |

`HARNESSMM_TOOL_SCOPE` selects which tools a follow-up may name:

| Scope | Follow-ups a plan may name |
| --- | --- |
| `reference` (default) | `terminal` only, exactly as the reference requires |
| `curated` | `terminal`, `bash`, `read`, `grep`, `find`, `ls`, `edit`, `write` |
| `any` | any active tool, including MCP and custom tools |

A decision model may choose between eligible follow-ups when `HARNESSMM_SELECTOR_MODEL`
(`provider/id`) is set, or the first available decision model is used; otherwise the session
model answers with a single label. pi's chat API does not expose same-model logprobs, so this
is an approximation of the reference selector, recorded in the ledger.

With policy version 10 or later the model authors the plan in the terminal arguments as
`chisel_plan`; the extension moves it into the text plan and removes it before the command runs.

## How it differs from the HarnessMM reference

"Reference" means the HarnessMM implementation in `integrations/deepseek_harness/*.mjs` of the
[upstream repository](https://github.com/microsoft/HarnessMinusMinus). Fidelity is this fork's
proof point, not a straitjacket: soundness and the measured quality/performance bar are fixed,
and fidelity is the default starting point.

| Mechanism | Reference | This extension | Verdict |
| --- | --- | --- | --- |
| Authoring instruction text | per-version text | byte-identical (tested) | reproduced |
| Selector prompt text | `CHOICE_SYSTEM` / `SELECTOR_SYSTEM` | byte-identical (tested) | reproduced |
| Plan contract (`<CHISEL_PLAN>`) | `parseBank` | ported, parity-tested | reproduced |
| Guard semantics | `localGuard`, `receiptGuard` | 115 differential comparisons | reproduced |
| Admission arithmetic | `deterministicAdmission`, `admit` | ported, parity-tested | reproduced |
| Certificate schema | `certified-native-substitution/v1` | ported | reproduced |
| Bank removal from the slow context | `compactSession` + projection | `context` hook | adapter-equivalent |
| Selector execution | same-model one-token logprobs | decision-model probabilities, then single-token shape check | **deviation** |
| v10 `chisel_plan` authoring | structured author stream | parsed | reproduced |
| Cross-turn retention (v5) | `PersistentBank` | not supported (version 5 is refused) | **out of scope** |
| Successor tool scope | v8/10 `terminal` only | `terminal` by default, wider opt-in | opt-in extension |

The recorded deviation is the selector. Where the reference cannot be reproduced on pi, the
extension records the approximation in its certificate ledger instead of claiming equality.

## How it differs from the existing pi port

This package is the maintained, published fork of the community pi port that ships inside the
upstream repository, `pi-harnessmm` (by jlon). It keeps that port's mechanism and its parity
tests unchanged.

What is different:

- **Published and maintained.** Packaged for `pi install` and the pi.dev gallery, with CI, a
  changelog, and a namespace under the maintainer.
- **Self-contained parity.** The reference modules the differential check compares against are
  vendored under `tests/reference/`, so the check runs without the full upstream checkout.
- **A documented fidelity contract.** The table above states exactly what is reproduced, what
  is adapter-equivalent, and what is a recorded deviation.
- **More of the reference implemented:** successor tool scope, a decision-model selector, and
  v10 `chisel_plan` authoring.

## How it differs from other token savers

There are several ways to cut an agent's tokens, and most of them shrink *what is sent* or
*what is written*. This extension removes *round trips*: it runs a follow-up tool call with no
model turn at all. Different axes, so they compose.

| Approach | Example | What it cuts | How |
| --- | --- | --- | --- |
| Terse output style | `pi-caveman` | output tokens (its npm description says about three quarters of them) | instructs the model to write in compressed "caveman" phrasing |
| Prose / context compression | `caveman-shrink`, the Caveman CLI | input tokens | rewrites tool descriptions and prose fields smaller before they are sent |
| Tool-output compaction / command rewrite | `pi-rtk-optimizer` (rtk) | input/context tokens | rewrites commands and compacts noisy tool output before the model sees it |
| Minimal-solution ruleset | `pi-ponytail` | tokens spent on unnecessary work | a "lazy senior dev" mode that steers the agent to the smallest thing that works |
| Compaction / summarization | built into many agents | input tokens in long sessions | replaces old history with a summary |
| Display compaction | `pi-compact-steps`, `pi-compact-tools` | nothing — the screen only | draws tool rows smaller in the terminal |
| **Decision reuse (this extension)** | **pi-harnessmm** | **whole model round trips** | runs already-determined follow-ups with no model call, and certifies each one |

- A style tool changes *how the model writes*; this extension does not touch the model's
  writing — it removes turns.
- A compression tool changes *what is sent*; this extension leaves the transcript as it is and
  simply does not need the next turn.
- They stack. Terser output, a smaller context, and fewer turns are independent savings; if you
  already use a caveman-style extension, pi-harnessmm reduces turns on top of it.

The descriptions above are those packages' own claims, not measured here.

## Safety

The `terminal` tool runs shell commands with the permissions of the pi process and captures
stdout and stderr in separate pipes. The controller preserves the tool's permissions and action
space; it never widens them. Guards are data, never code, and a guard that cannot be read defers
to the model instead of guessing.

- **Environment is scrubbed.** Variables whose name matches
  `key|password|secret|token|credential|passwd` are removed before a command runs.
- **Default timeout.** A command without `timeout_sec` is killed after 120 s (exit 124).
- **Two views of one receipt.** Guards evaluate the exact receipt; the model sees at most 8 KiB
  of each stream, keeping the tail.
- **Prompt section, not prompt replacement.** The authoring instruction is a prompt section, so
  pi patches only that section and other extensions keep their own.

## Testing and results

Run them yourself:

```bash
npm ci
npm test          # 92 tests
npm run typecheck # clean
npm run parity    # parity check passed: 115 comparisons, 0 disagreements
```

- **92 tests pass** (`node --test`). They cover the plan contract, the guards, admission, the
  certificate shape, the tool-scope dispatch, the selector, v10 authoring, and the READMEs.
- **115 differential comparisons** against the vendored reference, with zero disagreements.
  These pin the guard semantics and the admission arithmetic.
- **`tsc --noEmit` is clean.**
- **The measurement was inconclusive**, and the default reflects that. `scripts/measure.mjs`
  runs real tasks under both scopes; on a first three-task set the wider scope used fewer
  tokens on all three, but a later six-task set did not repeat that, and `curated` was worse on
  four of the six. See [docs/measurements/2026-12-08-tool-scope.md](./docs/measurements/2026-12-08-tool-scope.md).
  So the wider scope is opt-in, and no measured saving is claimed.

## License and attribution

Apache-2.0. The mechanism is HarnessMM by Yuhua Jiang, Chang Xu, Feifei Gao and Li Zhao; this
fork ports the community pi port by jlon. See [NOTICE](./NOTICE).

```bibtex
@misc{jiang2026harnessmmrecursiveselfimprovementharness,
  title={HarnessMM: Recursive Self-Improvement for Harness Token Efficiency},
  author={Yuhua Jiang and Chang Xu and Feifei Gao and Li Zhao},
  year={2026},
  eprint={2610.32813},
  archivePrefix={arXiv},
  primaryClass={cs.AI},
  url={https://arxiv.org/abs/2610.32813},
}
```
