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
{ "id": "inspect-chain", "prompt": "…", "workdir": ".", "success": "npm test >/dev/null 2>&1" }
```

- `prompt` — what the agent is asked to do.
- `workdir` — where the agent runs, relative to the repo root.
- `success` — a shell command run in the workdir after the agent finishes; exit 0 is success.

Keep the set small and fixed. Changing it changes the measurement.

## The decision rule

The default flips from `reference` to `curated` **only when**, over the whole fixed
set, complete-task tokens are no higher and task success is no lower for `curated`
than for `reference`. Until a run shows that, the default stays `reference`, and the
README quotes no measured saving.

The harness never changes the default. It reports; a person reads the table and makes
the change, with the `measure/results.json` for that run attached to the change.
