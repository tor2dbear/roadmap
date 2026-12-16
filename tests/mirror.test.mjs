// The mirror's guard, run against throwaway git repositories shaped like the product's
// history and an export beside them. No browser; it ignores the context the runner hands it.
import { mkdtemp, writeFile, mkdir, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { group, eq, ok } from "./assert.mjs";
import { MIRROR_SUBJECT } from "../scripts/check-mirror.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = join(ROOT, "scripts", "check-mirror.mjs");

// A product repo driven by steps: `commit(subject, files)` where files maps a path to its
// content (null deletes it), `branch`/`checkout`/`merge` for the merge-commit case.
async function scene() {
  const dir = await mkdtemp(join(tmpdir(), "roadmap-mirror-"));
  const prod = join(dir, "product"), exp = join(dir, "export");
  await mkdir(prod); await mkdir(exp);
  let day = 1;
  const git = (...a) => execFileSync("git", ["-C", prod, ...a], {
    encoding: "utf8",
    env: { ...process.env, GIT_AUTHOR_DATE: `2026-10-${String(day).padStart(2, "0")}T12:00:00Z`, GIT_COMMITTER_DATE: `2026-10-${String(day).padStart(2, "0")}T12:00:00Z` },
  });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@t"); git("config", "user.name", "t");
  const put = async (root, files) => {
    for (const [f, c] of Object.entries(files)) {
      const at = join(root, f);
      if (c === null) await rm(at, { force: true });
      else { await mkdir(dirname(at), { recursive: true }); await writeFile(at, c); }
    }
  };
  return {
    commit: async (subject, files) => { await put(prod, files); git("add", "-A"); git("commit", "-q", "--allow-empty", "-m", subject); day++; },
    exportHas: (files) => put(exp, files),
    chmod: (f, mode) => chmodSync(join(prod, f), mode),
    git,
    run: () => {
      try { return { code: 0, out: execFileSync("node", [SCRIPT, prod, exp], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; }
      catch (e) { return { code: e.status, out: String(e.stderr) }; }
    },
    done: () => rm(dir, { recursive: true, force: true }),
  };
}

export async function run() {
  group("spegeln skriver inte över arbete som gjorts i produkten");
  {
    // The shape of 2026-10-27: a reviewed fix merged straight into the product, an export
    // that does not carry it. The guard has to stop the run and name the file and commit.
    const s = await scene();
    await s.exportHas({ "app.js": "v1" });
    await s.commit(MIRROR_SUBJECT, { "app.js": "v1" });
    await s.commit("fix: a lookup table answered for keys nobody put there (#9)", { "app.js": "v2", "scripts/check-lookups.mjs": "x" });
    const r = s.run();
    eq(r.code, 1, "en fix som mergats i produkten stoppar speglingen");
    ok(/app\.js/.test(r.out) && /check-lookups/.test(r.out) && /lookup table/.test(r.out), `och säger vad och vem: ${r.out.split("\n").slice(2, 4).join(" | ")}`);
    await s.done();
  }
  {
    // A PR merged with a merge commit whose own commit predates the last mirror run. Walked
    // by date, the mirror commit came first and hid it.
    const s = await scene();
    await s.exportHas({ "app.js": "v1" });
    await s.commit(MIRROR_SUBJECT, { "app.js": "v1" });
    s.git("checkout", "-q", "-b", "feat");
    await s.commit("fix: work", { "app.js": "feat" });
    s.git("checkout", "-q", "main");
    await s.commit(MIRROR_SUBJECT, { "other.js": "m" });
    await s.exportHas({ "other.js": "m" });
    s.git("merge", "-q", "--no-ff", "feat", "-m", "Merge PR");
    eq(s.run().code, 1, "en gren mergad med merge-commit efter förra speglingen fångas");
    await s.done();
  }
  {
    // A change and its revert leave the product as the mirror wrote it: nothing to lose.
    const s = await scene();
    await s.exportHas({ "app.js": "v1" });
    await s.commit(MIRROR_SUBJECT, { "app.js": "v1" });
    await s.commit("fix", { "app.js": "v2" });
    await s.commit("Revert fix", { "app.js": "v1" });
    eq(s.run().code, 0, "en ändring som återställts stoppar inget");
    await s.done();
  }
  {
    // The work was moved to roadmap and the export now carries it: the run destroys nothing,
    // so it passes by itself — no override needed, and no override left to re-arm.
    const s = await scene();
    await s.exportHas({ "app.js": "v2" });
    await s.commit(MIRROR_SUBJECT, { "app.js": "v1" });
    await s.commit("fix", { "app.js": "v2" });
    eq(s.run().code, 0, "arbete som redan flyttats till roadmap stoppar inget");
    await s.done();
  }
  {
    // The product's own harvest, workflows and instance config are not the mirror's to keep.
    const s = await scene();
    await s.commit(MIRROR_SUBJECT, {});
    await s.commit("chore: sync roadmap data", { "data/roadmap.json": "{}", "ROADMAP.md": "x" });
    await s.commit("ci: bump", { ".github/workflows/pages.yml": "x", "sources.json": "{}" });
    eq(s.run().code, 0, "produktens egen skörd, workflows och konfiguration stoppar inget");
    await s.done();
  }
  {
    // A move into a safe path reports both ends: the old path is a deletion the mirror
    // would undo, so it counts, whatever the new path is called.
    const s = await scene();
    await s.exportHas({ "app.js": "v1" });
    await s.commit(MIRROR_SUBJECT, { "app.js": "v1" });
    await s.commit("move", { "app.js": null, "data/app.js": "v1" });
    eq(s.run().code, 1, "en flytt in under data/ gömmer inte att app.js togs bort");
    await s.done();
  }
  {
    // A non-ASCII name: git quotes it in line output, and a guard reading that spelling
    // found the file on neither side and let it be deleted.
    const s = await scene();
    await s.commit(MIRROR_SUBJECT, { "app.js": "v1" });
    await s.exportHas({ "app.js": "v1" });
    await s.commit("docs", { "räksmörgås.md": "x" });
    eq(s.run().code, 1, "en fil med å, ä och ö i namnet som exporten saknar stoppar speglingen");
    await s.done();
  }
  {
    // Only the mode changed: rsync -a would put the old one back.
    const s = await scene();
    await s.commit(MIRROR_SUBJECT, { "run.sh": "echo" });
    await s.exportHas({ "run.sh": "echo" });
    s.chmod("run.sh", 0o755);
    s.git("add", "-A"); s.git("commit", "-q", "-m", "make it executable");
    eq(s.run().code, 1, "en ren chmod +x i produkten som exporten saknar stoppar speglingen");
    await s.done();
  }
  {
    // A file replaced by a directory, already ported: the old path is a directory on both
    // sides now, and reading it as a file crashed the guard.
    const s = await scene();
    await s.commit(MIRROR_SUBJECT, { "lib": "file" });
    await s.commit("split", { "lib": null });
    await s.commit("split 2", { "lib/a.js": "a" });
    await s.exportHas({ "lib/a.js": "a" });
    const r = s.run();
    eq(r.code, 0, `en fil som blivit en katalog, redan flyttad hit, går igenom: ${r.out.trim().split("\n")[0]}`);
    await s.done();
  }
  {
    const s = await scene();
    await s.commit("fix: something", { "app.js": "x" });
    eq(s.run().code, 1, "utan någon tidigare spegling i historiken vägrar den");
    await s.done();
  }

  group("arbetsflödet signerar med det ankare spärren letar efter");
  {
    // A hand-copied string on both sides: reword the commit in the workflow and the guard
    // never finds its anchor again, failing every run.
    const wf = await readFile(join(ROOT, ".github", "workflows", "sync-product.yml"), "utf8");
    ok(wf.includes(`git commit -q -m "${MIRROR_SUBJECT}"`), `sync-product.yml committar med "${MIRROR_SUBJECT}"`);
    ok(/check-mirror\.mjs "\$RUNNER_TEMP\/etapp" "\$RUNNER_TEMP\/etapp-new"/.test(wf), "och kör spärren mot klonen och exporten");
  }
}
