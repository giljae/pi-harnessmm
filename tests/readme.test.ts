import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const en = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const ko = readFileSync(new URL("../README.ko.md", import.meta.url), "utf8");

test("the English README is the default and documents every required section", () => {
  for (const heading of [
    "## Purpose",
    "## Install",
    "## Usage",
    "## Examples",
    "## What you get",
    "## What to watch out for",
    "## Configuration",
    "## How it differs from the HarnessMM reference",
    "## How it differs from the existing pi port",
    "## How it differs from other token savers",
    "## Safety",
    "## Testing and results",
    "## License and attribution",
  ]) {
    assert.ok(en.includes(heading), `README.md is missing "${heading}"`);
  }
  assert.match(en, /README\.ko\.md/, "the default README links to the Korean translation");
});

test("the Korean README carries the same sections", () => {
  for (const heading of [
    "## 목적",
    "## 설치",
    "## 사용법",
    "## 예시",
    "## 장점",
    "## 주의할 점",
    "## 설정",
    "## HarnessMM 원본과의 차이",
    "## 기존 pi 포트와의 차이",
    "## 다른 토큰 절감 도구와의 차이",
    "## 안전",
    "## 테스트와 결과",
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
