# pi-harnessmm Phase 0 (Publishable Faithful Port) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the upstream `pi-harnessmm` pi port into an independent, publishable pi package in this repo, with packaging, self-contained parity testing, CI, NOTICE, and a detailed README.

**Architecture:** The repo root becomes the package. The upstream port's `extensions/`, `src/`, and `tests/` are imported unchanged; the three reference modules the differential parity script needs are vendored under `tests/reference/` so the repo is self-contained; packaging, CI, and documentation make it publishable.

**Tech Stack:** TypeScript (NodeNext, no build step; Node 22.19+ type stripping), Node's built-in test runner (`node --test`), the pi extension API (`@earendil-works/pi-coding-agent`), npm.

**Spec:** `docs/superpowers/specs/2026-12-08-pi-harnessmm-extended-design.md`

## Scope

This plan implements **Phase 0 only**. Phases 1–4 in the spec (any-tool reuse, cross-turn retention, streaming/v10, decision-model selector) get their own plans; do not start them here. Phase 0 must leave a working, testable, publishable package on its own.

The spec's token-accounting harness is deferred to the first phase that deviates from the reference (Phase 1). Phase 0 reproduces the reference mechanism unchanged, so its bar is met trivially and the parity suite is enough.

## Global Constraints

- npm package name `@giljae/pi-harnessmm`; license Apache-2.0; repo `https://github.com/giljae/pi-harnessmm`.
- `engines`: `node >=22.19.0`, `pi >=1.4.0`. No runtime `dependencies`; pi host packages are `peerDependencies` only.
- Keep the upstream mechanism unchanged and the parity suite green; the parity suite is the regression baseline, not a constraint on later phases.
- The published npm tarball must include `extensions/` and `src/`, and must exclude `tests/`, `scripts/`, and `node_modules` (use the `files` whitelist).
- README must be detailed, fact-based, easy to understand, and cover: what it does and why; how it differs from the HarnessMM reference; how it differs from the existing pi port; install/config/safety/attribution. No unmeasured token-savings figures.
- Attribution: keep the Apache-2.0 `LICENSE`; `NOTICE` names jlon and the HarnessMM authors (Yuhua Jiang, Chang Xu, Feifei Gao, Li Zhao).

## Review Focus

The five input classes or failure modes most likely to bite a user of this package. Each gets a test in the owning task.

1. **`pi` cannot load the package after the move** (wrong `pi` manifest or entry path). Expect `pi -e .` to start with the `terminal` tool and `/harnessmm` registered. → Task 3.
2. **The parity script silently passes when the vendored reference is missing.** Expect a missing/renamed reference module to fail loudly, never to skip. → Task 2.
3. **The published tarball omits `extensions/` or `src/`, or ships tests.** Expect `npm pack --dry-run` to list `extensions/` and `src/`, and to omit `tests/`. → Task 3.
4. **README claims contradict the spec's fidelity matrix** (calling a deviation "identical"). Expect the README to state every recorded deviation. → Task 5.
5. **`npm test` fails on a clean checkout** (undeclared dependency or Node version). Expect a clean `npm ci && npm test` on Node 22 in CI. → Tasks 1 and 4.

---

### Task 1: Import the port and get the upstream tests green

**Files:**
- Create (copied from upstream `pi-harnessmm/`): `extensions/harnessmm.ts`, `src/*.ts`, `tests/*.test.ts`, `tests/fixtures/upstream-contracts.json`, `tsconfig.json`, `.gitignore`
- Create: `package.json`, `.gitignore`

**Interfaces:**
- Consumes: nothing.
- Produces: `package.json` scripts `test`, `typecheck`, `parity`; `tsconfig.json` with `include: ["extensions","src","tests"]`.

- [ ] **Step 1: Clone the upstream repository and copy the port**

```bash
git clone --depth 1 https://github.com/microsoft/HarnessMinusMinus /tmp/HarnessMinusMinus
cp -R /tmp/HarnessMinusMinus/pi-harnessmm/extensions ./extensions
cp -R /tmp/HarnessMinusMinus/pi-harnessmm/src ./src
cp -R /tmp/HarnessMinusMinus/pi-harnessmm/tests ./tests
cp /tmp/HarnessMinusMinus/pi-harnessmm/tsconfig.json ./tsconfig.json
cp /tmp/HarnessMinusMinus/pi-harnessmm/.gitignore ./.gitignore
```

- [ ] **Step 2: Write `package.json`**

```json
{
  "name": "@giljae/pi-harnessmm",
  "version": "0.1.0",
  "description": "HarnessMM for pi: guarded decision reuse that runs a chain of dependent tool steps inside one call instead of one model round trip per step.",
  "license": "Apache-2.0",
  "type": "module",
  "scripts": {
    "test": "node --test 'tests/*.test.ts'",
    "typecheck": "tsc --noEmit",
    "parity": "node scripts/parity-check.mjs"
  },
  "peerDependencies": {
    "@earendil-works/pi-ai": "*",
    "@earendil-works/pi-coding-agent": "*",
    "typebox": "*"
  },
  "devDependencies": {
    "@types/node": "^22.20.5",
    "typescript": "5.9"
  },
  "engines": { "node": ">=22.19.0", "pi": ">=1.4.0" }
}
```

- [ ] **Step 3: Install and run the tests**

Run: `npm install && npm test`
Expected: 46 tests pass.

- [ ] **Step 4: Run the type checker**

Run: `npm run typecheck`
Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add extensions src tests tsconfig.json .gitignore package.json package-lock.json
git commit -m "feat: import upstream pi-harnessmm port"
```

---

### Task 2: Vendor the reference and self-contain the parity check

**Files:**
- Create (copied from upstream `integrations/deepseek_harness/`): `tests/reference/cot_jev.mjs`, `tests/reference/sar_v2.mjs`, `tests/reference/sar_admission.mjs`
- Modify: `scripts/parity-check.mjs` (import root)
- Test: `tests/reference-vendored.test.ts`

**Interfaces:**
- Consumes: `scripts/parity-check.mjs` from Task 1.
- Produces: the three reference modules importable from `tests/reference/`; their named exports `parseBank`, `localGuard`, `ExecutableSubdag`, `deterministicAdmission`, `admit`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/reference-vendored.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("the vendored reference exports the modules the parity check needs", async () => {
  const cot = await import("./reference/cot_jev.mjs");
  const sar = await import("./reference/sar_v2.mjs");
  const admission = await import("./reference/sar_admission.mjs");
  assert.equal(typeof cot.parseBank, "function");
  assert.equal(typeof sar.localGuard, "function");
  assert.equal(typeof sar.ExecutableSubdag, "function");
  assert.equal(typeof admission.deterministicAdmission, "function");
  assert.equal(typeof admission.admit, "function");
});

test("the parity check runs against the vendored reference and reports comparisons", () => {
  const run = spawnSync("node", ["scripts/parity-check.mjs"], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /parity check passed: \d+ comparisons, 0 disagreements/);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test`
Expected: the new test fails with `Cannot find module './reference/cot_jev.mjs'`.

- [ ] **Step 3: Vendor the reference modules**

```bash
mkdir -p tests/reference
cp /tmp/HarnessMinusMinus/integrations/deepseek_harness/cot_jev.mjs tests/reference/
cp /tmp/HarnessMinusMinus/integrations/deepseek_harness/sar_v2.mjs tests/reference/
cp /tmp/HarnessMinusMinus/integrations/deepseek_harness/sar_admission.mjs tests/reference/
```

- [ ] **Step 4: Point the parity script at the vendored reference**

In `scripts/parity-check.mjs`, replace the reference-root resolution (the `referenceRoot`/`root` block) with a fixed local root, and import from it:

```js
const root = new URL("../tests/reference/", import.meta.url);
const ref = {
  cot: await import(new URL("cot_jev.mjs", root)),
  sar: await import(new URL("sar_v2.mjs", root)),
  admission: await import(new URL("sar_admission.mjs", root)),
};
```

Keep the `../src/bank.ts`, `../src/guard.ts`, `../src/admission.ts`, and `../src/policy.ts` imports unchanged.

- [ ] **Step 5: Run the tests and the parity script**

Run: `npm test`
Expected: all tests pass, including the two new ones.

Run: `npm run parity`
Expected: `parity check passed: 115 comparisons, 0 disagreements`.

- [ ] **Step 6: Commit**

```bash
git add tests/reference tests/reference-vendored.test.ts scripts/parity-check.mjs
git commit -m "test: vendor the reference and self-contain the parity check"
```

---

### Task 3: Package metadata for pi and npm

**Files:**
- Modify: `package.json`
- Create: `CHANGELOG.md`, `NOTICE`
- Test: `tests/package-manifest.test.ts`

**Interfaces:**
- Consumes: `package.json` from Task 1.
- Produces: a pi-discoverable, npm-publishable manifest; `pi.extensions = ["./extensions/harnessmm.ts"]`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/package-manifest.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("the manifest declares the pi package surface", () => {
  assert.ok(pkg.keywords.includes("pi-package"), "needs the pi-package keyword for the gallery");
  assert.deepEqual(pkg.pi.extensions, ["./extensions/harnessmm.ts"]);
  assert.equal(pkg.name, "@giljae/pi-harnessmm");
  assert.equal(pkg.license, "Apache-2.0");
});

test("the tarball ships source and excludes tests", () => {
  assert.ok(pkg.files.includes("extensions"));
  assert.ok(pkg.files.includes("src"));
  assert.ok(!pkg.files.includes("tests"));
  assert.ok(!pkg.files.includes("scripts"));
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test 'tests/package-manifest.test.ts'`
Expected: FAIL — `pkg.keywords` is undefined.

- [ ] **Step 3: Add the packaging fields to `package.json`**

Add, keeping the fields from Task 1:

```json
"keywords": ["pi-package", "pi", "pi-extension", "harnessmm", "agent-harness", "token-efficiency", "decision-reuse"],
"repository": { "type": "git", "url": "git+https://github.com/giljae/pi-harnessmm.git" },
"homepage": "https://github.com/giljae/pi-harnessmm#readme",
"bugs": { "url": "https://github.com/giljae/pi-harnessmm/issues" },
"files": ["extensions", "src", "README.md", "CHANGELOG.md", "NOTICE", "LICENSE"],
"pi": { "extensions": ["./extensions/harnessmm.ts"] }
```

- [ ] **Step 4: Add `NOTICE`**

Copy the upstream `pi-harnessmm/NOTICE` verbatim, then add one line naming this fork's maintainer, e.g. `This fork is maintained at https://github.com/giljae/pi-harnessmm.` Keep the upstream attribution intact.

```bash
cp /tmp/HarnessMinusMinus/pi-harnessmm/NOTICE ./NOTICE
# then append the fork line in the editor
```

- [ ] **Step 5: Add `CHANGELOG.md`**

```markdown
# Changelog

## [0.1.0] - 2026-12-08

Faithful, publishable port of the upstream `pi-harnessmm` extension.

- `terminal` tool with `{return_code, stdout, stderr}` receipts.
- `<CHISEL_PLAN>` Executable Decision Graph contract, byte-identical authoring instruction (policy v1–v11).
- Guarded decision reuse and certified callback substitution.
- Bank removal from the slow context; `/harnessmm` ledger command.
```

- [ ] **Step 6: Run the tests and verify the tarball**

Run: `npm test`
Expected: all tests pass.

Run: `npm pack --dry-run`
Expected: the file list includes `extensions/` and `src/`; it does not include `tests/` or `scripts/`.

- [ ] **Step 7: Smoke-test that pi loads the package**

Run: `pi -e .`
Expected: the session starts with no extension error, the `terminal` tool is available, and `/harnessmm` is registered. Exit the session.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json CHANGELOG.md NOTICE tests/package-manifest.test.ts
git commit -m "feat: add pi and npm package metadata"
```

---

### Task 4: CI

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: the `test`, `typecheck`, and `parity` scripts.
- Produces: a CI run that fails on any of the three.

- [ ] **Step 1: Write the workflow**

```yaml
name: CI
on: [push, pull_request]
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - run: npm ci
      - run: npm test
      - run: npm run typecheck
      - run: npm run parity
```

- [ ] **Step 2: Verify the commands CI will run pass locally**

Run: `npm ci && npm test && npm run typecheck && npm run parity`
Expected: tests pass, typecheck clean, `parity check passed: 115 comparisons, 0 disagreements`.

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: run tests, typecheck and parity on push"
```

---

### Task 5: README

**Files:**
- Modify: `README.md` (currently the stub `# pi-harnessmm`)
- Create: `README.ko.md`
- Test: `tests/readme.test.ts`

**Interfaces:**
- Consumes: the manifest from Task 3, the fidelity matrix in the spec.
- Produces: an English default README and a Korean translation whose headings satisfy the spec's README requirements.

- [ ] **Step 1: Write the failing test**

```ts
// tests/readme.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const en = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const ko = readFileSync(new URL("../README.ko.md", import.meta.url), "utf8");

test("the English README is the default and documents every required section", () => {
  for (const heading of [
    "## What it does",
    "## How it differs from the HarnessMM reference",
    "## How it differs from the existing pi port",
    "## Install",
    "## Configuration",
    "## Usage",
    "## Examples",
    "## Safety",
    "## License and attribution",
  ]) {
    assert.ok(en.includes(heading), `README.md is missing "${heading}"`);
  }
  assert.match(en, /README\.ko\.md/, "the default README links to the Korean translation");
});

test("the Korean README carries the same sections", () => {
  for (const heading of [
    "## 무엇을 하는가",
    "## HarnessMM 원본과의 차이",
    "## 기존 pi 포트와의 차이",
    "## 설치",
    "## 설정",
    "## 사용법",
    "## 예시",
    "## 안전",
    "## 라이선스 및 귀속",
  ]) {
    assert.ok(ko.includes(heading), `README.ko.md is missing "${heading}"`);
  }
  assert.match(ko, /README\.md/, "the Korean README links back to the default");
});

test("neither README claims unmeasured savings", () => {
  assert.doesNotMatch(en, /%\s*(fewer|less|saving)/i);
  assert.doesNotMatch(ko, /%\s*(?:절감|감소)/);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test 'tests/readme.test.ts'`
Expected: FAIL — `README.ko.md` does not exist.

- [ ] **Step 3: Write `README.md` (English, default) and `README.ko.md` (Korean)**

Use exactly these headings. English first, then the identical content in Korean.

English headings and content:

- `# pi-harnessmm` — one-line summary, a `[한국어](./README.ko.md)` link, and the `pi install @giljae/pi-harnessmm` command.
- `## What it does` — guarded decision reuse and certified callback substitution in plain language, with the compile-then-test example.
- `## How it differs from the HarnessMM reference` — the spec's fidelity matrix in user terms: reproduced, adapter-equivalent, recorded deviation, and the `reference` mode.
- `## How it differs from the existing pi port` — factually: the maintained, published fork of jlon's port; in Phase 0 the mechanism is the same and the additions are packaging, CI, the vendored parity check, a documented fidelity contract, and ongoing maintenance; list planned additions with status.
- `## Install` — `pi install @giljae/pi-harnessmm` and `pi -e`.
- `## Configuration` — `HARNESSMM_POLICY`, `HARNESSMM_TRAIN_PRIORS`, and (Phase 0) that `HARNESSMM_TOOL_SCOPE` is not yet implemented.
- `## Usage` — the model authors the bank automatically; there is no special command; control returns on exhaustion, an unreadable guard, a native error, or abstention; `/harnessmm` prints the ledger.
- `## Examples` — at least three, each runnable or copy-pasteable and commented: a `<CHISEL_PLAN>` bank, a session transcript showing a chain run and its certificate, and a configuration example.
- `## Safety` — permissions unchanged, env scrubbed, default timeout, separate streams, prompt section not prompt replacement.
- `## License and attribution` — Apache-2.0, NOTICE, and the HarnessMM citation.

Korean headings, kept in the same order and with the same content: `# pi-harnessmm` with an
`[English](./README.md)` link, `## 무엇을 하는가`, `## HarnessMM 원본과의 차이`,
`## 기존 pi 포트와의 차이`, `## 설치`, `## 설정`, `## 사용법`, `## 예시`, `## 안전`,
`## 라이선스 및 귀속`.

State every deviation the spec records; never write "identical" where the spec says
"deviation". Reference measured results only from the test suite or the token-accounting
harness. No claim may appear in one language only.

- [ ] **Step 4: Run the tests**

Run: `npm test`
Expected: all tests pass, including the three README tests.

- [ ] **Step 5: Commit**

```bash
git add README.md README.ko.md tests/readme.test.ts
git commit -m "docs: write the bilingual fact-based README"
```

---

## Self-Review

- **Spec coverage:** Phase 0 items of the spec (import upstream, parity green, packaging, CI, NOTICE, README) map to Tasks 1–5. Phases 1–4 are explicitly out of scope and deferred to their own plans.
- **Step scan:** each step names one action with a checkable result; code blocks are limited to exact manifest values, test assertions, the parity import change, and the CI file.
- **Type/name consistency:** `extensions/harnessmm.ts` is used in the manifest (Task 3) and the smoke test (Task 3 Step 7); `tests/reference/` (Task 2) matches the parity import root; README headings in Task 5 match the test's list.
- **Review Focus:** all five lines have an owning task and a test.
- **Proportion:** the plan is short relative to the spec; it delegates the vendoring and packaging to exact commands rather than transcribing the port.
