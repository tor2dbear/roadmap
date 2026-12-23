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

// A step by name, as its content: every line from its `- name:` to the next line indented no
// deeper (the next step, or the job's end), trimmed, with comment and blank lines dropped, so a
// reworded comment is not drift but an `env:` line is. null when absent.
export function step(yml, name) {
  const lines = yml.replace(/\r\n/g, "\n").split("\n");
  const at = lines.findIndex((l) => new RegExp("^\\s*- name: " + name + "\\b").test(l));
  if (at < 0) return null;
  const indent = lines[at].match(/^\s*/)[0].length;
  let to = lines.findIndex((l, i) => i > at && l.trim() && l.match(/^\s*/)[0].length <= indent);
  if (to < 0) to = lines.length;
  return lines.slice(at, to).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).join("\n");
}
export const cloneStep = (yml) => step(yml, "Clone source repos");

// The clone, and the harvest that reads the token for issue states: both have to agree for a
// private source to work, and a clone step left on GH_TOKEN would otherwise read as a match.
const STEPS = ["Clone source repos", "Harvest"];

export function drift(generated, product) {
  for (const name of STEPS) {
    const want = step(generated, name);
    const have = step(product, name);
    if (want == null) return `the generated workflow has no "${name}" step`;
    if (have == null) return `the product's workflow has no "${name}" step`;
    if (want !== have) return `the product's "${name}" step differs from the generated one`;
  }
  return null;
}

const isMain = (() => {
  try { return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); } catch { return false; }
})();
if (isMain) {
  const [gen, prod = ""] = process.argv.slice(2);
  let msg;
  try { msg = drift(readFileSync(gen, "utf8"), readFileSync(prod, "utf8")); }
  catch (e) { msg = `could not compare: ${e.message}`; }
  if (msg) console.log(`::warning::Workflow drift: ${msg}. The mirror does not carry workflows — update tor2dbear/etapp's ${prod.split("/").pop() || "workflow"} by a pull request there.`);
  else console.log("✓ the product's clone and harvest steps match the generated ones");
}
