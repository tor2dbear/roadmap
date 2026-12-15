// The query grammar's own check, run from the suite so a local `npm test` covers it too.
// It lives in scripts/ because CI runs it as a step of its own; this only asks that it
// passes. No browser; it ignores the context the runner hands it.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { group, ok } from "./assert.mjs";

const exec = promisify(execFile);
const SCRIPT = fileURLToPath(new URL("../scripts/check-query.mjs", import.meta.url));

export async function run() {
  group("sökgrammatiken");
  let out = "";
  try { out = (await exec("node", [SCRIPT], { maxBuffer: 1 << 24 })).stdout; }
  catch (e) { out = String(e.stdout || "") + String(e.stderr || ""); }
  ok(/^✓ query:/m.test(out), `scripts/check-query.mjs går igenom: ${out.trim().split("\n").slice(0, 4).join(" | ")}`);
}
