import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakePi } from "./support/fake-pi.ts";
import harnessmm from "../extensions/harnessmm.ts";

const policy = (version: number) => JSON.stringify({ version, enabled: true, maximum_candidates: 16, maximum_fast_steps: 8, maximum_public_bytes: 65536 });

test("an unsupported policy version is refused with a clear message", () => {
  process.env.HARNESSMM_POLICY = policy(5);
  const { api } = createFakePi();
  assert.throws(() => harnessmm(api), /policy version 5/);
});

test("a supported policy version loads", () => {
  process.env.HARNESSMM_POLICY = policy(6);
  const { api } = createFakePi();
  assert.doesNotThrow(() => harnessmm(api));
});
