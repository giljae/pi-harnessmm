#!/usr/bin/env node
/**
 * Opt-in measurement harness: complete-task tokens and success for the
 * `reference` and `curated` successor scopes.
 *
 * It runs the real `pi` binary, so it needs a configured provider and spends
 * real tokens. It never runs in CI. See docs/MEASUREMENT.md for the task-set
 * shape and the decision rule. `--dry-run` prints the plan without spawning pi.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { piArgs, scopeEnv, usageFromJsonl } from "../src/measure.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");
const scopes = ["reference", "curated"];
const tasks = JSON.parse(readFileSync(resolve(repoRoot, "measure/tasks.json"), "utf8"));

function runOne(task, scope) {
  const cwd = resolve(repoRoot, task.workdir ?? ".");
  const run = spawnSync("pi", [...piArgs(task.prompt), "-e", repoRoot], {
    cwd,
    env: { ...process.env, ...scopeEnv(scope) },
    encoding: "utf8",
    timeout: 600_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const usage = usageFromJsonl(run.stdout ?? "");
  const check = spawnSync(task.success, { cwd, shell: true, encoding: "utf8" });
  return {
    task: task.id,
    scope,
    tokens: usage.tokens,
    assistantMessages: usage.assistantMessages,
    success: check.status === 0,
    ...(run.status !== 0 ? { error: `pi exited ${run.status}` } : {}),
  };
}

const rows = [];
for (const task of tasks) {
  for (const scope of scopes) {
    if (dryRun) {
      rows.push({ task: task.id, scope, tokens: null, assistantMessages: 0, success: null, planned: true });
      continue;
    }
    rows.push(runOne(task, scope));
  }
}

const widths = [24, 10, 8, 6, 8];
const pad = (value, n) => String(value).padEnd(n);
console.log(["task", "scope", "tokens", "msgs", "success"].map((header, i) => pad(header, widths[i])).join(""));
for (const row of rows) {
  console.log(
    [
      pad(row.task, widths[0]),
      pad(row.scope, widths[1]),
      pad(row.tokens ?? "-", widths[2]),
      pad(row.assistantMessages, widths[3]),
      pad(row.success === null ? "-" : row.success ? "yes" : "no", widths[4]),
    ].join(""),
  );
}

if (dryRun) {
  console.log("\ndry run: no pi invocation");
  process.exit(0);
}

for (const task of tasks) {
  const reference = rows.find(row => row.task === task.id && row.scope === "reference");
  const curated = rows.find(row => row.task === task.id && row.scope === "curated");
  const tokensOk = !reference || !curated || reference.tokens === null || curated.tokens === null || curated.tokens <= reference.tokens;
  const successOk = Boolean(reference?.success) && Boolean(curated?.success);
  console.log(`bar ${task.id}: ${tokensOk && successOk ? "meets" : "does not meet"} (curated tokens <= reference and success not lower)`);
}

writeFileSync(resolve(repoRoot, "measure/results.json"), JSON.stringify(rows, null, 2) + "\n");
