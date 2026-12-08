# pi-harnessmm

Remove repeated model reasoning calls by running tool actions the model already
decided. A [pi](https://pi.dev) extension.

[한국어](./README.ko.md)

From a checkout:

```bash
pi -e ./
```

## What it does

When an agent works, most of its cost is the model deciding what to do after each tool
result. HarnessMM keeps the same decisions but removes some of the round trips: the
model writes down the follow-up tool calls it has *already fully determined*, then makes
one root call. Every follow-up whose guard holds against the previous tool result runs
immediately, and each run is certified as one reasoning callback that did not happen.

The model is the "slow actor". Its plan is an **Executable Decision Graph**. The
extension implements two mechanisms from HarnessMM:

- **Guarded decision reuse (GDR):** a follow-up action runs only when the previous tool
  receipt satisfies the guard the model wrote for it.
- **Certified callback substitution (CCS):** each such run records a certificate binding
  the exact command, the exact receipt, and the reasoning call it replaced.

### Example: compile, then test

The usual flow for "compile `example.py`, then test it" is: the model calls `compile`;
the tool returns an exit code; the model wakes up, reads it, and calls the test.

With pi-harnessmm, the model states the second half up front: *if the compile succeeds,
run the tests*. After `compile` returns `0`, the test runs with no second model request.
If the compile fails, the guard does not hold and control returns to the model. Nothing
is skipped on the success path — only the model round trip.

### The plan the model writes

Before a root call, the model may put one bank in its message:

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

Rules the parser enforces, identical to the reference:

- labels are unique `A`..`P`; `predecessor_id` is `root` or an earlier label
- `guard` keys are limited to `return_code`, `stdout_contains`, `stdout_equals`,
  `stderr_empty`, `json_equals`
- every guard field must be listed in `required_receipt_fields`
- every argument must be fully literal and match the `terminal` schema; an argument with
  `${...}` or `{{...}}` is a contract violation and must wait for a later turn
- exactly one bank and exactly one root call per turn

## How it differs from the HarnessMM reference

"Reference" means the HarnessMM implementation in `integrations/deepseek_harness/*.mjs`
of the upstream repository. Fidelity is this fork's proof-point, not a straitjacket:
soundness and the measured quality/performance bar are fixed, and fidelity is the
default starting point.

| Mechanism | Reference | This extension | Verdict |
| --- | --- | --- | --- |
| Authoring instruction text | per-version text | byte-identical (tested) | reproduced |
| Selector prompt text | `CHOICE_SYSTEM` / `SELECTOR_SYSTEM` | byte-identical (tested) | reproduced |
| Bank contract (`<CHISEL_PLAN>`) | `parseBank` | ported, parity-tested | reproduced |
| Guard semantics | `localGuard`, `receiptGuard` | 115 differential comparisons | reproduced |
| Admission arithmetic | `deterministicAdmission`, `admit` | ported, parity-tested | reproduced |
| Certificate schema | `certified-native-substitution/v1` | ported | reproduced |
| Bank removal from the slow context | `compactSession` + projection | `context` hook | adapter-equivalent |
| Selector execution | same-model one-token logprobs | decision-model probabilities, then single-token shape check | **deviation** |
| v10 `chisel_plan` authoring | structured author stream | parsed | reproduced |
| Cross-turn retention (v5) | `PersistentBank` | not supported (version 5 is refused) | **out of scope** |
| Successor tool scope | v8/v10 `terminal` only | `terminal` only (wider opt-in) | opt-in extension |

The recorded deviations are the selector and, in the other direction, the two port gaps
this fork plans to close. Where the reference cannot be reproduced on pi, the extension
records the approximation in its certificate ledger instead of claiming equality.

## How it differs from the existing pi port

This package is the maintained, published fork of the community pi port that ships
inside the upstream repository, `pi-harnessmm` (by jlon). It keeps that port's mechanism
and its parity tests unchanged.

What is different right now:

- **Packaged and maintained.** It is packaged for publication to `pi install` and the
  pi.dev gallery, with CI, a changelog, and a namespace under the maintainer.
- **Self-contained parity.** The reference modules the differential check compares
  against are vendored under `tests/reference/`, so the check runs without the full
  upstream checkout.
- **A documented fidelity contract.** The table above states exactly what is reproduced
  and what is not.

Implemented in this version:

- A configurable **successor** tool scope (`HARNESSMM_TOOL_SCOPE`, default `reference`).
- A probability-based selector through pi decision models, with a session-model fallback.
- v10 `chisel_plan` structured authoring.

Policy versions 1–5 are refused: they author a bank shape without node guards, which this port
does not execute.

## Install

From this checkout:

```bash
pi -e ./
```

Once the package is published to npm (name `@giljae/pi-harnessmm`), add it to your
settings with:

```bash
pi install @giljae/pi-harnessmm
```

The extension registers the `terminal` tool. It returns a native receipt
`{return_code, stdout, stderr}` with the two streams kept separate, and it replaces
`bash` for work that benefits from a bank.

Requires pi >= 1.4.0 and Node >= 22.19.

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
| 1–5 | not supported | the extension refuses them; they author a bank shape without node guards |
| 7 | net saving must beat a 1024-token threshold | selector cost charged as `max(selector_upper_tokens, bytes(state))` |
| 6 (default) | same, plus a single eligible candidate commits deterministically | no selector request |
| 8, 10 | priors-based; a frozen TRAIN category median must exist | fails closed without `HARNESSMM_TRAIN_PRIORS` |

`HARNESSMM_TOOL_SCOPE` selects which tools a bank's **successors** may name:

| Scope | Successors a bank may name |
| --- | --- |
| `reference` (default) | `terminal` only, exactly as the reference requires |
| `curated` | `terminal`, `bash`, `read`, `grep`, `find`, `ls`, `edit`, `write` |
| `any` | any active tool, including MCP and custom tools |

The root call is always `terminal`: pi gives tool execution only to a tool, so the orchestrator
must be the tool the model calls. `reference` is the default because `curated` has not been
measured against the reference yet. How that measurement is made and the decision rule are in
[docs/MEASUREMENT.md](./docs/MEASUREMENT.md).

The selector chooses the next action. When a pi decision model is available it uses that model's
`choice` probabilities (committing only at or above a 0.5 confidence); otherwise it falls back to a
single-token session-model check. The model is `HARNESSMM_SELECTOR_MODEL` (`provider/id`) or the
first available decision model. pi's chat API does not expose same-model logprobs, so this is an
approximation of the reference selector, recorded in the ledger.

With policy version 10 or later the model authors the bank in the terminal arguments as
`chisel_plan`; the extension moves it into the text bank and removes it before the command runs.

## Usage

There is no special command to learn. Work with pi normally. When several dependent
commands are already fully determined, the model authors a bank before its root call.
The extension runs the eligible successors and returns control to the model on
exhaustion, an unreadable guard, a native error, or the selector abstaining.

Run `/harnessmm` to print this session's ledger: banks authored, banks removed from the
slow context, certified substitutions, deferrals, and selector abstentions.

## Examples

### 1. A bank (the compile-then-test plan)

The `<CHISEL_PLAN>` block under "What it does" is a complete example: candidate `A` runs
the build when the root succeeded, and `B` runs the tests only when `A` both succeeded
and printed `PASS`.

### 2. A session that reused two decisions

After a turn that substituted two follow-ups, the tool result ends with a report like:

```text
harnessmm: completed; 2 substitution(s) certified
root: exit=0
A: exit=0
B: exit=0
callbacks bypassed: 2
complete-task cost: authoring turn 1234 tokens, selector 0 tokens
```

Each substitution also writes a certificate. This is the shape (the receipt hash is
abbreviated here):

```json
{
  "schema": "certified-native-substitution/v1",
  "bank_sha256": "1a2b…",
  "candidate_id": "A",
  "bypassed_slow_callback_id": "call_abc:omitted:1",
  "predecessor_callback_id": "call_root",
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

Run pi with a frozen policy for this shell:

```bash
export HARNESSMM_POLICY='{"version":6,"enabled":true,"maximum_candidates":16,"maximum_fast_steps":8,"maximum_public_bytes":65536}'
pi -e ./
```

## Safety

The `terminal` tool runs shell commands with the permissions of the pi process and
captures stdout and stderr in separate pipes. The controller preserves the tool's
permissions and action space; it never widens them. Guards are data, never code, and a
guard that cannot be read defers to the model instead of guessing.

- **Environment is scrubbed.** Variables whose name matches
  `key|password|secret|token|credential|passwd` are removed before a command runs.
- **Default timeout.** A command without `timeout_sec` is killed after 120 s (exit 124).
- **Two views of one receipt.** Guards evaluate the exact receipt; the model sees at
  most 8 KiB of each stream, keeping the tail.
- **Prompt section, not prompt replacement.** The authoring instruction is a prompt
  section, so pi patches only that section and other extensions keep their own.

## License and attribution

Apache-2.0. The mechanism is HarnessMM by Yuhua Jiang, Chang Xu, Feifei Gao and Li Zhao;
this fork ports the community pi port by jlon. See [NOTICE](./NOTICE).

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
