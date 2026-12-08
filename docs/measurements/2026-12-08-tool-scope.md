# Tool-scope measurement — 2026-12-08

Harness: `node scripts/measure.mjs`. **Tokens** are complete-task assistant usage summed
from pi's JSON stream. **Success** is each task's own check. The default stays `reference`.

## Run 1 — 3 tasks × 2 repeats

| task | reference | curated | Δ |
| --- | ---: | ---: | ---: |
| add-mul | 49,294 | 42,220 | −14.4% |
| add-square | 34,198 | 31,963 | −6.5% |
| read-and-write | 23,912 | 20,411 | −14.6% |

All success. Bar met on this set.

## Run 2 — 6 tasks × 1 repeat (added read-only, add-two, fix-bug)

| task | reference | curated | success |
| --- | ---: | ---: | --- |
| add-mul | 24,311 | 60,464 | yes / yes |
| add-square | 25,588 | 24,626 | yes / yes |
| read-and-write | 23,001 | 29,627 | yes / yes |
| read-only | 18,566 | 17,310 | yes / yes |
| add-two | 65,812 | 97,407 | yes / yes |
| fix-bug | 59,108 | 61,509 | yes / yes |

Bar **not met**: `curated` is worse on 4 of 6 tasks. Keep `reference`.

## Reading

Two things are true and both matter:

1. **The sign is not stable.** Run 1 (3 tasks, 2 repeats) favoured `curated`; Run 2
   (6 tasks, 1 repeat) did not. `add-mul` alone went from −14% to +149% between runs.
2. **Variance dominates.** A single run per cell cannot decide the default: the model
   chooses how many turns and whether to author a bank, and that choice swings the
   token count more than the scope does.

The decision rule in [MEASUREMENT.md](../MEASUREMENT.md) is therefore not satisfied by
this evidence, and the default stays `reference`. A decision needs many repeats per cell
and a larger, more representative set. Until then, `reference` is the default and the
README quotes no measured saving.
