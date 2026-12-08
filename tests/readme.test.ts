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
