import { test } from "node:test";
import assert from "node:assert/strict";
import { decideFromClassifier } from "../src/selector.ts";

const answer = (choice: string, confidence: number) => ({ choice, probabilities: { [choice]: confidence }, confidence });

test("a confident eligible choice commits", () => {
  assert.deepEqual(decideFromClassifier(answer("A", 0.9), ["A", "B"], 0.5), { label: "A", path: "classifier" });
});

test("a choice that is not eligible abstains", () => {
  assert.equal(decideFromClassifier(answer("C", 0.9), ["A", "B"], 0.5).label, "?");
});

test("a low-confidence choice abstains", () => {
  assert.equal(decideFromClassifier(answer("A", 0.4), ["A", "B"], 0.5).label, "?");
});
