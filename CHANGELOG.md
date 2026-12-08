# Changelog

## [0.5.2] - 2026-12-08

- Use `pi install npm:@giljae/pi-harnessmm` in the READMEs, matching the form the pi.dev gallery shows.

## [0.5.1] - 2026-12-08

- Rewrote the README (English and Korean) for first-time readers: purpose, install, usage, examples, what you get, what to watch out for, configuration, differences from the reference and the existing port, a comparison with other token-saving tools, safety, and test results.

## [0.5.0] - 2026-12-08

- Opt-in measurement harness (`scripts/measure.mjs`) for complete-task tokens and success under the `reference` and `curated` scopes, with the default decision rule in `docs/MEASUREMENT.md`.

## [0.4.1] - 2026-12-08

- Refuse policy versions 1–5 with a clear error instead of crashing in admission. They author a bank shape without node guards, which this port does not execute.

## [0.4.0] - 2026-12-08

- v10 `chisel_plan` structured authoring: a bank in the terminal arguments is parsed as a bank and removed before the command runs.

## [0.3.0] - 2026-12-08

- Probability-based selector: a pi decision model's `choice` probabilities choose the next bank action; a session-model single-token check is the fallback.
- The selector path (classifier or token) is recorded in the ledger.

## [0.2.0] - 2026-12-08

- Configurable successor tool scope: `HARNESSMM_TOOL_SCOPE` accepts `reference` (default), `curated`, and `any`.
- Receipt normalization maps any pi tool result to the canonical `{return_code, stdout, stderr}` receipt.
- Bank successors may name the scoped tools; the root stays `terminal`.

## [0.1.0] - 2026-12-08

Faithful, publishable port of the upstream `pi-harnessmm` extension.

- `terminal` tool with `{return_code, stdout, stderr}` receipts.
- `<CHISEL_PLAN>` Executable Decision Graph contract, byte-identical authoring instruction (policy v1–v11).
- Guarded decision reuse and certified callback substitution.
- Bank removal from the slow context; `/harnessmm` ledger command.
