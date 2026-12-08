# Measuring the tool scopes

`HARNESSMM_TOOL_SCOPE` chooses which tools a bank's **successors** may name. The
default is `reference` (only `terminal`) because the wider `curated` scope has not
been measured against it. This document is how that measurement is made and how the
default is allowed to change.

The harness drives the real `pi` binary, so it needs a configured provider and
**spends real tokens**. It is opt-in and never runs in CI.

## Run it

```bash
node scripts/measure.mjs --dry-run   # print the plan, spawn nothing
node scripts/measure.mjs             # run every task under both scopes
node scripts/measure.mjs --repeat 3  # three runs each; the summary reports the median
```

For each task and each scope it runs `pi --mode json --print --no-session <prompt> -e <repo>`
with `HARNESSMM_TOOL_SCOPE` set, sums the assistant usage from the JSON stream for a
complete-task token count, then runs the task's `success` command. It prints a table,
prints whether each task cleared the bar, and writes `measure/results.json`.

A run that reports no assistant usage is recorded as `-`, not `0`, so a missing
measurement cannot be mistaken for a free one.

## The task set

`measure/tasks.json` is a fixed list:

```json
{ "id": "add-mul", "fixture": "math", "prompt": "…", "success": "node …" }
```

- `prompt` — what the agent is asked to do.
- `fixture` — a directory under `measure/fixtures/` copied into a fresh temp dir for the run, so the repo is never touched. Omit it to run in `workdir`.
- `workdir` — used only when there is no `fixture`; a directory relative to the repo root.
- `success` — a shell command run in the working directory after the agent finishes; exit 0 is success.

`--repeat N` runs each task and scope N times and the summary reports the median
complete-task tokens and the success count, to blunt single-run variance. Keep the set
small and fixed. Changing it changes the measurement.

## The decision rule

The default flips from `reference` to `curated` **only when**, over the whole fixed
set, complete-task tokens are no higher and task success is no lower for `curated`
than for `reference`. Until a run shows that, the default stays `reference`, and the
README quotes no measured saving.

The harness never changes the default. It reports; a person reads the table and makes
the change, with the `measure/results.json` for that run attached to the change.

The first two runs are recorded in
[measurements/2026-12-08-tool-scope.md](./measurements/2026-12-08-tool-scope.md): the
sign is not stable across runs, so the default stays `reference`.
