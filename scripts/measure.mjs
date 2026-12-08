#!/usr/bin/env node
/**
 * Opt-in measurement harness: complete-task tokens and success for the
 * `reference` and `curated` successor scopes.
 *
 * It runs the real `pi` binary, so it needs a configured provider and spends
 * real tokens. It never runs in CI. See docs/MEASUREMENT.md for the task-set
 * shape, the fixture convention, and the decision rule. `--dry-run` prints the
 * plan without spawning pi; `--repeat N` runs each task/scope N times and the
 * summary reports the median.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { piArgs, scopeEnv, usageFromJsonl } from "../src/measure.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const flag = name => argv.includes(name);
const value = name => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
};

const dryRun = flag("--dry-run");
const repeat = Math.max(1, Number(value("--repeat") ?? 1));
const scopes = ["reference", "curated"];
const tasks = JSON.parse(readFileSync(resolve(repoRoot, "measure/tasks.json"), "utf8"));

function runOne(task, scope, run) {
  let workdir = resolve(repoRoot, task.workdir ?? ".");
  let temp;
  if (task.fixture) {
    temp = mkdtempSync(join(tmpdir(), "harnessmm-measure-"));
    cpSync(resolve(repoRoot, "measure/fixtures", task.fixture), temp, { recursive: true });
    workdir = temp;
  }
  try {
    const spawned = spawnSync("pi", [...piArgs(task.prompt), "-e", repoRoot], {
      cwd: workdir,
      env: { ...process.env, ...scopeEnv(scope) },
      encoding: "utf8",
      timeout: 600_000,
      maxBuffer: 64 * 1024 * 1024,
    });
    const usage = usageFromJsonl(spawned.stdout ?? "");
    const check = spawnSync(task.success, { cwd: workdir, shell: true, encoding: "utf8" });
    return {
      task: task.id,
      scope,
      run,
      tokens: usage.tokens,
      assistantMessages: usage.assistantMessages,
      success: check.status === 0,
      ...(spawned.status !== 0 ? { error: `pi exited ${spawned.status}` } : {}),
    };
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}

const rows = [];
if (dryRun) {
  for (const task of tasks) {
    for (const scope of scopes) {
      for (let run = 0; run < repeat; run++) {
        rows.push({ task: task.id, scope, run, tokens: null, assistantMessages: 0, success: null, planned: true });
      }
    }
  }
} else {
  for (const task of tasks) {
    for (const scope of scopes) {
      for (let run = 0; run < repeat; run++) rows.push(runOne(task, scope, run));
    }
  }
}

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

const summary = [];
for (const task of tasks) {
  for (const scope of scopes) {
    const runs = rows.filter(row => row.task === task.id && row.scope === scope);
    summary.push({
      task: task.id,
      scope,
      tokens: median(runs.map(row => row.tokens).filter(tokens => typeof tokens === "number")),
      runs: runs.length,
      planned: runs.every(row => row.success === null),
      success: runs.every(row => row.success === true),
      successRate: runs.filter(row => row.success).length,
    });
  }
}

const widths = [24, 10, 9, 7, 9];
const pad = (value, n) => String(value).padEnd(n);
console.log(["task", "scope", "tokens*", "runs", "success"].map((header, i) => pad(header, widths[i])).join(""));
for (const item of summary) {
  console.log(
    [
      pad(item.task, widths[0]),
      pad(item.scope, widths[1]),
      pad(item.tokens ?? "-", widths[2]),
      pad(item.runs, widths[3]),
      pad(item.planned ? "-" : item.success ? "yes" : `no (${item.successRate}/${item.runs})`, widths[4]),
    ].join(""),
  );
}
console.log("* median across runs");

if (dryRun) {
  console.log("\ndry run: no pi invocation");
  process.exit(0);
}

for (const task of tasks) {
  const reference = summary.find(item => item.task === task.id && item.scope === "reference");
  const curated = summary.find(item => item.task === task.id && item.scope === "curated");
  const tokensOk = !reference || !curated || reference.tokens === null || curated.tokens === null || curated.tokens <= reference.tokens;
  const successOk = Boolean(reference?.success) && Boolean(curated?.success);
  console.log(`bar ${task.id}: ${tokensOk && successOk ? "meets" : "does not meet"}`);
}

writeFileSync(resolve(repoRoot, "measure/results.json"), JSON.stringify({ rows, summary }, null, 2) + "\n");
