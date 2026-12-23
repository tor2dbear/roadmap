#!/usr/bin/env node
// Have tor2dbear/etapp's workflows drifted from the ones the generator writes?
//
// The mirror never carries `.github/workflows` into the product: SYNC_TOKEN has no `workflow`
// scope, on purpose, since a token that can rewrite CI can run anything with the repo's
// secrets. So the generator writes the product's workflows and etapp holds copies of them, put
// there by pull request; a fix here reaches etapp only that way. This compares each workflow
// with the generated one — everything but the comments — and warns, naming the first step that
// differs. It never fails the run and never writes.
//
//   node scripts/check-workflow-drift.mjs <generated workflow> <product's workflow>
//
// Before etapp deployed with the generated pages.yml it ran its own sync.yml, which
// committed data hourly to a repo nothing published, and a check.yml whose scripts the
// mirror had deleted (`etapps-arbetsfloden-har-glidit`).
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

// A whole workflow as its content: comment and blank lines and trailing spaces are not drift;
// everything else is, indentation included, since in YAML it decides what a line belongs to.
export const content = (yml) =>
  yml.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim() && !l.trim().startsWith("#")).join("\n");

export function drift(generated, product) {
  if (!generated.trim()) return "the generated workflow is empty";
  if (!product.trim()) return "the product has no such workflow";
  if (content(generated) === content(product)) return null;
  // Name the first step that differs, so the warning says where to look.
  const names = [...generated.matchAll(/^\s*- name: (.+)$/gm)].map((m) => m[1].trim());
  const at = names.find((n) => step(generated, n) !== step(product, n));
  return at ? `the product's "${at}" step differs from the generated one` : "the product's workflow differs from the generated one";
}

const isMain = (() => {
  try { return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); } catch { return false; }
})();
if (isMain) {
  const [gen = "", prod = ""] = process.argv.slice(2);
  const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
  const msg = drift(read(gen), read(prod));
  if (msg) console.log(`::warning::Workflow drift: ${msg}. The mirror does not carry workflows — update tor2dbear/etapp's ${prod.split("/").pop() || "workflow"} by a pull request there.`);
  else console.log(`✓ the product's ${prod.split("/").pop()} matches the generated one`);
}
