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
  assert.ok(pkg.files.includes("README.ko.md"), "the default README links to README.ko.md");
  assert.ok(!pkg.files.includes("tests"));
  assert.ok(!pkg.files.includes("scripts"));
});
