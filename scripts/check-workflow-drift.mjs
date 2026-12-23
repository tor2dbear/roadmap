#!/usr/bin/env node
// Has tor2dbear/etapp's own clone step drifted from the one the generator writes?
//
// The mirror never carries `.github/workflows` into the product: SYNC_TOKEN has no `workflow`
// scope, on purpose, since a token that can rewrite CI can run anything with the repo's
// secrets. So etapp keeps its own `sync.yml`, and a fix to the clone step here reached only new
// exports while etapp kept the old one (`privata-kallrepon-klonas-inte-i-produktens-deploy`).
// This compares the two steps — the commands, not the comments — and warns. It never fails
// the run and never writes: the fix is a pull request to etapp, by someone who can.
//
//   node scripts/check-workflow-drift.mjs <generated workflow> <product's workflow>
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The `run:` body of the step named "Clone source repos", as its commands: trimmed, with
// comment and blank lines dropped, so a reworded comment is not drift. null when absent.
export function cloneStep(yml) {
  const lines = yml.split("\n");
  const at = lines.findIndex((l) => /^\s*- name: Clone source repos\b/.test(l));
  if (at < 0) return null;
  const from = lines.findIndex((l, i) => i > at && /^\s+run: \|\s*$/.test(l));
  if (from < 0) return null;
  const indent = lines[at].match(/^\s*/)[0].length;
  let to = lines.findIndex((l, i) => i > from && l.trim() && l.match(/^\s*/)[0].length <= indent);
  if (to < 0) to = lines.length;
  return lines.slice(from + 1, to).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).join("\n");
}

export function drift(generated, product) {
  const want = cloneStep(generated);
  const have = cloneStep(product);
  if (want == null) return "the generated workflow has no clone step";
  if (have == null) return "the product's workflow has no clone step";
  return want === have ? null : "the product's clone step differs from the generated one";
}

const isMain = (() => {
  try { return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); } catch { return false; }
})();
if (isMain) {
  const [gen, prod] = process.argv.slice(2);
  let msg;
  try { msg = drift(readFileSync(gen, "utf8"), readFileSync(prod, "utf8")); }
  catch (e) { msg = `could not compare: ${e.message}`; }
  if (msg) console.log(`::warning::Workflow drift: ${msg}. The mirror does not carry workflows — update tor2dbear/etapp's ${prod.split("/").pop()} by a pull request there.`);
  else console.log("✓ the product's clone step matches the generated one");
}
