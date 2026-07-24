import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("mobile Create Match cannot publish while advancing to the details step", async () => {
  const modal = await readFile(new URL("components/create-match-modal.tsx", root), "utf8");
  const page = await readFile(new URL("app/page.tsx", root), "utf8");

  assert.match(modal, /if \(step < 3\) \{\s*event\.preventDefault\(\);\s*onContinue\(\);\s*return;/);
  assert.match(modal, /<form onSubmit=\{handleSubmit\}/);
  assert.match(modal, /key="continue" type="button"[\s\S]*?event\.preventDefault\(\); onContinue\(\);/);
  assert.match(modal, /key="publish" type="submit"/);
  assert.match(page, /setMobileCreateStep\(window\.matchMedia\("\(max-width: 800px\)"\)\.matches \? 1 : 3\)/);
});
