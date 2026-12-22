#!/usr/bin/env node
// Does the exported product actually work? `export-product.mjs` generates tor2dbear/etapp —
// the repo people fork — and the mirror used to push it on the export's word alone: green
// meant "the export ran", not "the result runs". Nothing read the product afterwards, so a
// broken sources.json, a file dropped from COPY or a package.json script pointing at nothing
// would be green here and broken there, and the first to notice would be the first stranger
// to fork it (`produktspegeln-ar-obevakad`).
//
// So `sync-product.yml` runs this on the generated directory before the push, and a failure
// stops the push. It runs with *this* repo's tools, from here: the product deliberately
// ships no test runner, so the checks cannot live there.
//
//   node scripts/check-export.mjs <generated product dir>
//
// No browser: the board's files are copied byte for byte from this repo, whose suite renders
// them on every PR, and the only way the export can break them is to drop them — which the
// file check below catches. Node builtins only, like everything the product-side scripts use.
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// What a fork cannot run without. Not the whole COPY list — a doc dropped from the export is
// a smaller failure — but every file something else loads or a reader is sent to first.
export const REQUIRED = [
  "index.html", "app.js", "format.js", "styles.css",
  "scripts/harvest.mjs", "scripts/roadmap.mjs", "scripts/check-bundle.mjs",
  "scripts/lib/bundle-guard.mjs", "scripts/lib/frontmatter.mjs", "scripts/lib/adapters.mjs",
  "scripts/lib/repo.mjs", "scripts/sources.schema.json",
  "package.json", "sources.json", "board.config.json", "wrangler.jsonc", ".assetsignore",
  "README.md", "CONVENTION.md", "AGENTS.md", "templates/puck.md", "roadmap/example.md",
];

const exists = async (f) => { try { await readFile(f); return true; } catch { return false; } };
const run = (cmd, args, opts) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
// The error's own line, not the stack's tail ("Node.js v22…" says nothing).
const why = (e) => {
  const lines = String(e.stderr || e.stdout || e.message).trim().split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /(Error|✗)\b/.test(l)) || lines[lines.length - 1] || "failed";
};

async function jsFiles(dir, prefix = "") {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const rel = prefix + e.name;
    if (e.isDirectory()) out.push(...await jsFiles(path.join(dir, e.name), rel + "/"));
    else if (/\.(m?js)$/.test(e.name)) out.push(rel);
  }
  return out;
}

export async function checkExport(dir) {
  // The real path: every script started below decides whether it is the entry point by
  // comparing its own (real) location with argv, and a path through a symlink made the bundle
  // guard return at once and count as a pass.
  dir = realpathSync(dir);
  const problems = [];
  const at = (rel) => path.join(dir, rel);

  for (const f of REQUIRED) if (!await exists(at(f))) problems.push(`missing ${f}`);

  // The JSON a fork edits first, and the one npm reads.
  const json = {};
  for (const f of ["package.json", "sources.json", "board.config.json"]) {
    try { json[f] = JSON.parse(await readFile(at(f), "utf8")); } catch (e) { problems.push(`${f} does not parse: ${e.message}`); }
  }
  // Every npm script that runs a file of ours names one that was exported.
  for (const [name, cmd] of Object.entries((json["package.json"] || {}).scripts || {})) {
    for (const m of String(cmd).matchAll(/\bnode\s+(\S+\.m?js)\b/g)) {
      if (!await exists(at(m[1]))) problems.push(`package.json script "${name}" runs ${m[1]}, which was not exported`);
    }
  }
  if (problems.length) return problems; // the runs below need those files

  for (const f of await jsFiles(dir)) {
    try { run(process.execPath, ["--check", at(f)]); } catch (e) { problems.push(`${f} does not parse: ${why(e)}`); }
  }

  // The harvest and the CLI, offline, on a copy: a fake source repo holding the product's
  // own example puck, read through ROADMAP_LOCAL_ROOT — the path a fork's CI takes too.
  const tmp = await mkdtemp(path.join(tmpdir(), "check-export-"));
  try {
    const copy = path.join(tmp, "product");
    // Not the clone's .git: the check runs on the tree the mirror is about to commit.
    await cp(dir, copy, { recursive: true, filter: (src) => path.basename(src) !== ".git" });
    const repo = path.join(tmp, "repos", "example-repo");
    await mkdir(path.join(repo, "roadmap"), { recursive: true });
    await cp(at("roadmap/example.md"), path.join(repo, "roadmap", "example.md"));
    await writeFile(path.join(copy, "sources.json"), JSON.stringify({
      $schema: "./scripts/sources.schema.json",
      defaultBranch: "main",
      sources: [{ repo: "example/example-repo", adapter: "pucks", path: "roadmap" }],
    }, null, 2));
    try {
      run(process.execPath, [path.join(copy, "scripts/harvest.mjs")], {
        cwd: copy,
        env: { ...process.env, ROADMAP_ROOT: copy, ROADMAP_LOCAL_ROOT: path.join(tmp, "repos"), ROADMAP_PREVIOUS_URL: "", GITHUB_TOKEN: "", GH_TOKEN: "" },
      });
      const data = JSON.parse(await readFile(path.join(copy, "data/roadmap.json"), "utf8"));
      if (!(data.items || []).some((i) => i.slug === "example")) problems.push("the harvest ran but did not produce the example puck");
    } catch (e) { problems.push(`the harvest fails on the exported product: ${why(e)}`); }
    try {
      const out = run(process.execPath, [path.join(copy, "scripts/roadmap.mjs"), "list"], { cwd: repo });
      if (!/example/.test(out)) problems.push("the roadmap CLI ran but did not list the example puck");
    } catch (e) { problems.push(`the roadmap CLI fails on the exported product: ${why(e)}`); }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }

  // The guard that travels with the product, on the product as generated.
  try { run(process.execPath, [at("scripts/check-bundle.mjs")], { cwd: dir }); }
  catch (e) { problems.push(`the bundle guard fails on the exported product: ${why(e)}`); }

  return problems;
}

// Real paths on both sides, as check-mirror.mjs does: comparing a URL built from argv with
// import.meta.url (which Node resolves) failed through a symlink or a `#` in the path, and the
// check then exited 0 having run nothing — a silent pass in front of a push.
const isMain = (() => {
  try { return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); } catch { return false; }
})();
if (isMain) {
  const dir = process.argv[2];
  if (!dir) { console.error("usage: node scripts/check-export.mjs <generated product dir>"); process.exit(2); }
  const problems = await checkExport(path.resolve(dir));
  if (problems.length) {
    console.error("The exported product is broken — not mirroring it:\n");
    problems.forEach((p) => console.error("  ✗ " + p));
    process.exit(1);
  }
  console.log("✓ export runs — files, JSON, syntax, harvest, CLI and bundle guard");
}
