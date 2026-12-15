// The authoring CLI, run for real against a throwaway `roadmap/` directory. It writes
// pucks in other people's repos, so what it leaves on disk is the thing to measure —
// not what it prints. No browser; it ignores the context the runner hands it.
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { group, eq, ok } from "./assert.mjs";

const exec = promisify(execFile);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "scripts", "roadmap.mjs");

async function repo(files) {
  const dir = await mkdtemp(join(tmpdir(), "roadmap-cli-"));
  await mkdir(join(dir, "roadmap"));
  for (const [name, text] of Object.entries(files)) await writeFile(join(dir, "roadmap", name + ".md"), text);
  const run = async (...args) => {
    try { await exec("node", [CLI, ...args], { cwd: dir }); return 0; } catch (e) { return e.code || 1; }
  };
  const read = (name) => readFile(join(dir, "roadmap", name + ".md"), "utf8");
  return { dir, run, read, done: () => rm(dir, { recursive: true, force: true }) };
}

const puck = (title, extra = "") => `---\ntitle: ${title}\nstatus: next\nupdated: 2026-09-01\n${extra}---\n\nBody.\n`;

export async function run() {
  group("parent vägrar en cykel även när sluggen måste citeras");
  {
    // A slug that opens with a digit is written quoted (`parent: "2fa-login"`), and the
    // cycle walk read the field with its quotes on — looked for a puck by that name,
    // found none, and let the loop be written.
    const r = await repo({ "2fa-login": puck("2FA"), api: puck("API") });
    eq(await r.run("parent", "api", "2fa-login"), 0, "första länken skrivs");
    ok(/parent: "2fa-login"/.test(await r.read("api")), "citerad, som en slugg som börjar med en siffra ska");
    eq(await r.run("parent", "2fa-login", "api"), 1, "den som sluter loopen vägras");
    ok(!/parent:/.test(await r.read("2fa-login")), "och ingenting skrevs i 2fa-login");
    await r.done();
  }

  group("issue tar bara ett heltal");
  {
    // `0x10` and `1.5` are numbers to Number(), and were written as an issue link that
    // pointed somewhere nobody meant — and reported as a success.
    const r = await repo({ ett: puck("Ett") });
    for (const bad of ["0x10", "1.5", "1e2", "-3", " "]) {
      eq(await r.run("issue", "ett", bad), 1, `"${bad}" vägras`);
    }
    ok(!/issue:/.test(await r.read("ett")), "och ingen av dem skrevs");
    eq(await r.run("issue", "ett", "42"), 0, "men 42 skrivs");
    ok(/issue: 42/.test(await r.read("ett")), "som ett tal");
    await r.done();
  }
}
