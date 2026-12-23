// What ends up on roadmap.tor2dbear.com, asserted rather than remembered.
//
// The rule itself lives in `scripts/check-bundle.mjs`, not here, and that is the
// point: it runs from `predeploy` and from CI, where a test runner and a browser are
// not installed. This file asserts the rule holds for *this* repo, and — the half
// that was missing twice over — that the guard is actually wired into every path
// that uploads a bundle, including the exported product.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { auditBundle, matcher, served } from "../scripts/check-bundle.mjs";
import { group, eq, ok } from "./assert.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export async function run() {
  group("roten får sluta med snedstreck eller inte");
  {
    // Every path inside auditBundle is built by concatenation, so the root had to end
    // in a separator — and the one caller passes `fileURLToPath(new URL("..", …))`,
    // which always does. This file's own ROOT is built the same way, so the suite
    // inherited the assumption it was supposed to be testing and could not see it.
    // Found in the sibling repo, by the first test ever written against the function
    // by someone who passed the path the obvious way and got back the guard's loudest
    // message — "no .assetsignore" — about a repo where the file was sitting there.
    const bare = ROOT.replace(/\/$/, "");
    const a = await auditBundle(bare);
    const b = await auditBundle(bare + "/");
    ok(!a.fatal, `en vanlig sökväg läses inte som en saknad lista (${a.fatal || "ok"})`);
    eq(a.looseTracked, b.looseTracked, "samma svar med och utan avslutande snedstreck");
    eq(a.looseOnDisk, b.looseOnDisk, "och samma läsning av arbetskatalogen");
  }

  group("skalets höjder har en vh-tvilling");
  {
    // Codex, #49. Två deklarationer håller scrollporten inne i skalet: `body`s höjd och
    // chipparadens tak. Bägge är skrivna i dynamiska vyportenheter, och en webbläsare som
    // inte kan `dvh` slänger *hela* deklarationen — alltså är fallbacken inte artighet
    // utan själva regeln, i en webbläsare som inte heller har någon sidscroll att räddas
    // av. Läst ur filen, inte ur en renderad sida: det som saknas syns bara i källan.
    const css = await readFile(ROOT + "styles.css", "utf8");
    // Radbunden, så `body {` inte träffar `body.scroll-locked {` eller ett `.chiprow`
    // inuti en media-fråga före det riktiga.
    const regel = (sel) => {
      const i = css.indexOf("\n" + sel + " {");
      return i < 0 ? null : css.slice(i, css.indexOf("}", i));
    };
    for (const [sel, prop] of [["body", "height"], [".chiprow", "max-height"]]) {
      const kropp = regel(sel);
      ok(kropp, `regeln ${sel} finns att läsa`);
      if (!kropp) continue;
      const rader = kropp.split("\n").map((l) => l.trim())
        .filter((l) => l.startsWith(prop + ":")).map((l) => l.replace(/\s+/g, " "));
      // `\d+vh` matchar inte `30dvh` — siffran måste stå direkt före `vh` — vilket är
      // precis vad som skiljer tvillingen från originalet.
      const dyn = (l) => /\d+dvh\b/.test(l), stat = (l) => /\d+vh\b/.test(l);
      ok(rader.some(dyn), `${sel} { ${prop} } är skriven i dvh: ${JSON.stringify(rader)}`);
      ok(rader.some(stat), `och har en vh-tvilling: ${JSON.stringify(rader)}`);
      // Ordningen är hela mekanismen: tvillingen måste stå *före*, annars vinner den.
      ok(rader.findIndex(stat) < rader.findIndex(dyn), `och står före den: ${JSON.stringify(rader)}`);
    }
  }

  group("ingenting oavsiktligt skeppas");
  {
    // Three readings, because the git index and the directory wrangler uploads are
    // not the same set of files. Each has caught something the others could not:
    // `tests/` (#23) and a scratch probe (#29) were tracked; `*.tmp.*` was gitignored
    // and invisible to the index; `fonts/LICENSE.md` was inside a directory the
    // earlier name-only check never looked into.
    const a = await auditBundle(ROOT);
    ok(!a.fatal, `.assetsignore finns och gick att läsa (${a.fatal || "ok"})`);
    ok(a.tracked.length > 20, `git svarade med något (${a.tracked.length} filer)`);
    eq(a.looseTracked, [], `varje spårad fil är serverad eller utesluten — dessa är ingetdera: ${JSON.stringify(a.looseTracked)}`);
    eq(a.looseOnDisk, [], `inget i arbetskatalogen skulle följa med oavsiktligt — dessa skulle: ${JSON.stringify(a.looseOnDisk)}`);
    eq(a.listGap, [], `allt git ignorerar utesluts också ur bundlen — dessa saknas i .assetsignore: ${JSON.stringify(a.listGap)}`);

    // `SERVED` says what *may* ship, not what must — an instance without `_headers`
    // is not broken, and the product has none. But the board itself has to be there,
    // or the patterns have rotted into names that match nothing.
    const core = ["index.html", "format.js", "app.js", "styles.css"];
    eq(core.filter((f) => !a.tracked.includes(f) || !served(f)), [],
      "brädans egna filer finns och räknas som serverade");
  }

  group("allt index.html laddar följer med till varje ställe brädan hamnar på");
  {
    // index.html is the list of what the board needs; every copy of the board has its
    // own list of what to carry, written by hand. format.js was added to the page and
    // to the product's COPY, and left out of the product's Pages build — so a fork
    // rendered fine and failed every edit. This reads the page's own script and style
    // references and asks each hand-written list for them.
    const html = await readFile(ROOT + "index.html", "utf8");
    const own = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"#:]+)"/g)]
      .map((m) => m[1]).filter((f) => !f.startsWith("data/"));
    ok(own.includes("format.js") && own.includes("app.js") && own.includes("styles.css"),
      `läste sidans egna filer: ${JSON.stringify(own)}`);
    const exporter = await readFile(ROOT + "scripts/export-product.mjs", "utf8");
    const copy = (exporter.match(/const COPY = \[([\s\S]*?)\];/) || [])[1] || "";
    const pagesCp = (exporter.match(/\n\s*cp (index\.html[^\n]*?) _site\//) || [])[1] || "";
    const mirror = await readFile(ROOT + ".github/workflows/sync-product.yml", "utf8");
    const demoCp = (mirror.match(/\n\s*cp ([^\n]*?) "\$RUNNER_TEMP\/site\/demo\/"/) || [])[1] || "";
    ok(pagesCp && demoCp, `hittade kopieringsraderna: ${JSON.stringify([pagesCp, demoCp])}`);
    for (const f of own) {
      ok(copy.includes(`"${f}"`), `produktens COPY tar med ${f}`);
      ok(pagesCp.split(/\s+/).includes(f), `produktens Pages-bygge kopierar ${f}`);
      ok(demoCp.split(/\s+/).includes(f), `demots spegling kopierar ${f}`);
    }
  }

  group("mönstermatcharen följer gitignores två former");
  {
    // Found by running the guard in the sibling site repo, whose `.assetsignore` has a
    // slashed pattern: matched segment by segment, `demo/data/build.mjs` equals none of
    // `demo`, `data` or `build.mjs`, so it excluded nothing and the file was reported as
    // about to be published. No pattern in *this* repo has a slash, which is exactly why
    // it went unnoticed here — worth checking anyway, since the first slashed pattern
    // anyone adds would otherwise be silently inert.
    const m = (pat, rel) => matcher(pat)(rel);
    eq(m("roadmap", "roadmap/x.md"), true, "utan snedstreck: matchar på alla nivåer");
    eq(m("roadmap", "roadmap"), true, "och katalogen själv");
    eq(m("demo/data/build.mjs", "demo/data/build.mjs"), true, "med snedstreck: hela sökvägen");
    eq(m("demo/data/build.mjs", "build.mjs"), false, "men inte ett löst segment");
    eq(m("*.tmp.*", "probe.tmp.mjs"), true, "globb utan snedstreck");
    eq(m("*.tmp.*", "sub/probe.tmp.mjs"), true, "på alla nivåer");
    eq(m("demo/*.log", "demo/a.log"), true, "globb med snedstreck, förankrad");
    eq(m("demo/*.log", "other/a.log"), false, "och bara där");

    // gitignore's third form, and the one the first fix missed: a *leading* slash is
    // what anchors a pattern that has no slash of its own. `/scripts` is root-anchored
    // while `scripts` matches at any depth — and the leading slash was left on `p`, so
    // it was compared against a `rel` that never carries one and matched nothing at all.
    // The guard would then report a deliberately excluded file as loose and fail the
    // deploy: the safe direction, and still wrong.
    eq(m("/demo/data/build.mjs", "demo/data/build.mjs"), true, "inledande snedstreck: samma sökväg");
    eq(m("/demo/*.log", "demo/a.log"), true, "och samma globb");
    eq(m("/demo/*.log", "x/demo/a.log"), false, "men förankrad i roten");
    eq(m("/scripts", "scripts"), true, "en katalog med bara inledande snedstreck");
    eq(m("/scripts", "a/scripts"), false, "matchar inte längre ner");

    // A directory pattern has to answer for what is *inside* it too: `git ls-files`
    // hands the walker whole file paths, so a pattern that only matched the directory
    // entry would call every tracked file under it loose.
    eq(m("/scripts", "scripts/check-bundle.mjs"), true, "och för filerna under sig");
    eq(m("demo/data", "demo/data/roadmap.json"), true, "samma sak för en förankrad katalog");
    eq(m("/scripts", "scriptsy/x.js"), false, "men bara vid en katalogfog");
  }

  group("vakten körs innan något laddas upp");
  {
    // The guard existed and did not guard: `npm run deploy` calls wrangler directly,
    // and sync.yml — which deploys hourly on a schedule, with no PR gate in front of
    // it — went Harvest → `npx wrangler deploy`. Asked of the scripts rather than of
    // one name, so a new upload path is held to the same rule instead of skipping it.
    const pkg = JSON.parse(await readFile(ROOT + "package.json", "utf8"));
    const uploads = Object.keys(pkg.scripts).filter((k) =>
      /wrangler\s+(deploy|versions\s+upload)/.test(pkg.scripts[k]));
    ok(uploads.length > 0, `det finns skript som laddar upp bundlen (${JSON.stringify(uploads)})`);
    const unguarded = uploads.filter((k) => !/check-bundle\.mjs/.test(pkg.scripts["pre" + k] || ""));
    eq(unguarded, [], `vart och ett har en pre-hook som kör vakten — dessa saknar: ${JSON.stringify(unguarded)}`);

    // And the scheduled deploy, which npm's pre-hooks never see: it runs wrangler
    // through npx. Order matters, so this asserts position, not presence.
    const sync = await readFile(ROOT + ".github/workflows/sync.yml", "utf8");
    const guardAt = sync.indexOf("node scripts/check-bundle.mjs");
    const deployAt = sync.indexOf("npx wrangler deploy");
    ok(guardAt !== -1, "sync.yml kör vakten");
    ok(deployAt !== -1, "och deployar med wrangler");
    ok(guardAt !== -1 && deployAt !== -1 && guardAt < deployAt,
      `och vakten står före deployen (${guardAt} < ${deployAt})`);
  }

  group("varje wrangler-uppladdning går genom vakten");
  {
    // The fifth finding on this guard, and the one that should end the series: npm's
    // pre-hooks only fire when the script is invoked *through npm*. Every documented
    // path went around them — the README told adopters to set Cloudflare's deploy
    // command to `npx wrangler deploy`, the generated product README said the same,
    // and pr-preview.yml ran `npx wrangler versions upload` directly *after* the
    // harvest, so even the `npm test` earlier in that job had checked a different tree.
    //
    // So this stops naming files and asks the repo instead: find every invocation,
    // then prove each one is guarded. A sixth bypass cannot be added quietly.
    const files = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
      .split("\n").filter(Boolean).filter((f) => !/\.(woff2|png|ico)$/.test(f));
    const INVOKE = /(npx wrangler|"wrangler) +(deploy|versions upload)/;

    const hits = [];
    for (const f of files) {
      // `roadmap/` is history — a landed puck describing what the deploy used to be —
      // and this file quotes the command in its own comments and assertions. Neither
      // runs anything. Nor do the vendored shared rules' Markdown files (`.shared/**/*.md`):
      // prose from tor2dbear/shared, describing other repos' deploy settings, and not ours to
      // edit. Their scripts (`.shared/ci/*.mjs`) are still scanned. Every other file is fair game.
      if (f.startsWith("roadmap/") || f === "tests/shipping.test.mjs") continue;
      if (f.startsWith(".shared/") && f.endsWith(".md")) continue;
      const text = await readFile(ROOT + f, "utf8");
      text.split("\n").forEach((line, i) => { if (INVOKE.test(line)) hits.push({ f, n: i + 1, line: line.trim() }); });
    }
    ok(hits.length >= 3, `det finns uppladdningar att granska (${hits.length})`);

    const pkg = JSON.parse(await readFile(ROOT + "package.json", "utf8"));
    const guardedScript = (line) => Object.keys(pkg.scripts).some((k) =>
      line.includes(`"${k}"`) && /check-bundle\.mjs/.test(pkg.scripts["pre" + k] || ""));
    const workflowGuarded = async (f, n) => {
      const text = await readFile(ROOT + f, "utf8");
      const guard = text.split("\n").findIndex((l) => /check-bundle\.mjs/.test(l));
      return guard !== -1 && guard + 1 < n; // and it has to come first
    };

    const unguarded = [];
    for (const h of hits) {
      if (h.f === "package.json" && guardedScript(h.line)) continue;
      if (h.f.startsWith(".github/workflows/") && await workflowGuarded(h.f, h.n)) continue;
      // The exporter writes the product's package.json; that one line is guarded by the
      // `predeploy` beside it. Scoped to the line, not the file — excluding the whole
      // file let the *prose* in the generated README point at bare `wrangler deploy`
      // and pass, which is the bypass this group exists to catch. Found by sabotage.
      if (h.f === "scripts/export-product.mjs" && /^deploy:\s*"wrangler deploy",?$/.test(h.line)
          && /predeploy:\s*"node scripts\/check-bundle\.mjs"/.test(await readFile(ROOT + h.f, "utf8"))) continue;
      unguarded.push(`${h.f}:${h.n}`);
    }
    eq(unguarded, [], `varje wrangler-anrop är grindat — dessa är inte: ${JSON.stringify(unguarded)}`);
  }

  group("produkten får vakten också");
  {
    // The finding that made the guard a script instead of a test. `export-product.mjs`
    // generates tor2dbear/etapp, whose README sends users straight to `wrangler
    // deploy` — so without this they can publish a stray root file exactly as this
    // repo twice did, and they are the people who did not write any of this.
    //
    // Read as source rather than imported: the exporter writes files when it runs.
    const src = await readFile(ROOT + "scripts/export-product.mjs", "utf8");
    ok(/"scripts\/check-bundle\.mjs"/.test(src), "COPY tar med vakten till produkten");
    ok(/predeploy:\s*"node scripts\/check-bundle\.mjs"/.test(src),
      "och den genererade package.json kopplar in den före deploy");
    // The product ships no test runner and no browser, which is *why* the guard is a
    // dependency-free script. If it ever grows an import beyond node builtins, it
    // stops working there — silently, since the export would still copy the file.
    // The guard is two files now, the instance's map and the shared rulebook; the map may
    // import the rulebook and nothing else, and the rulebook only builtins.
    const imports = async (f) => [...(await readFile(ROOT + f, "utf8")).matchAll(/^import .*? from "([^"]+)"/gm)].map((m) => m[1]);
    const map = await imports("scripts/check-bundle.mjs");
    eq(map.filter((i) => !i.startsWith("node:") && i !== "./lib/bundle-guard.mjs"), [],
      `vaktens karta importerar bara regelverket: ${JSON.stringify(map)}`);
    const rules = await imports("scripts/lib/bundle-guard.mjs");
    eq(rules.filter((i) => !i.startsWith("node:")), [], `regelverket importerar bara node-builtins: ${JSON.stringify(rules)}`);
    ok(/"scripts\/lib"/.test(src), "COPY tar med regelverket (scripts/lib) till produkten");
  }

  group("sajten får regelverket genererat, inte för hand");
  {
    // The site's copy of the guard was maintained by hand and drifted twice. The mirror
    // copies the rulebook beside it now; the site's own check-bundle.mjs keeps only its map.
    const sync = await readFile(ROOT + ".github/workflows/sync-product.yml", "utf8");
    ok(/cp scripts\/lib\/bundle-guard\.mjs "\$RUNNER_TEMP\/site\/scripts\/lib\/"/.test(sync),
      "speglingen till etapp-site kopierar scripts/lib/bundle-guard.mjs");
    // And the rulebook holds no instance's map: a SERVED written there would be every repo's.
    const rules = await readFile(ROOT + "scripts/lib/bundle-guard.mjs", "utf8");
    ok(!/^(export )?const SERVED\b/m.test(rules), "regelverket har ingen egen SERVED-karta");
  }

  group("speglingen publicerar ingen trasig produkt");
  {
    // The mirror pushed tor2dbear/etapp on the export's word: green meant it ran, not that the
    // result runs. check-export.mjs runs the product, and the workflow runs it before the push.
    const { checkExport } = await import("../scripts/check-export.mjs");
    const { execFileSync } = await import("node:child_process");
    const { mkdtemp, rm, unlink } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const out = await mkdtemp(tmpdir() + "/export-");
    try {
      execFileSync(process.execPath, [ROOT + "scripts/export-product.mjs", out], { stdio: "ignore" });
      eq(await checkExport(out), [], "en färsk export går att köra");
      await unlink(out + "/format.js");
      ok((await checkExport(out)).includes("missing format.js"), "och en export utan format.js stoppas");
      // Through a symlink: every script decides whether it is the entry point by its real
      // path, and the guard used to return early there and count as a pass.
      const { symlink, writeFile } = await import("node:fs/promises");
      execFileSync(process.execPath, [ROOT + "scripts/export-product.mjs", out], { stdio: "ignore" });
      await writeFile(out + "/leak.txt", "x");
      await symlink(out, out + "-link");
      ok((await checkExport(out + "-link")).some((p) => /bundle guard/.test(p)), "en lösfil fångas också genom en symlänk");
      await rm(out + "-link", { force: true });
      // And the script itself, started through a symlinked checkout: it used to compare a URL
      // built from argv with import.meta.url, miss, and exit 0 having checked nothing.
      await symlink(ROOT, out + "-repo");
      let code = 0;
      try { execFileSync(process.execPath, [out + "-repo/scripts/check-export.mjs"], { stdio: "ignore" }); }
      catch (e) { code = e.status; }
      eq(code, 2, "check-export genom en symlänk kör (och kräver en katalog) i stället för att tyst lyckas");
      await rm(out + "-repo", { force: true });
    } finally {
      await rm(out, { recursive: true, force: true });
    }
    const sync = await readFile(ROOT + ".github/workflows/sync-product.yml", "utf8");
    const pushes = [...sync.matchAll(/^\s+git push\s*$/gm)].map((m) => m.index);
    eq(pushes.length, 2, "två pushar: produkten och sajten");
    // On the tree the rsync built and is about to commit — etapp keeps its own config — not
    // on the export alone.
    const productCheck = sync.indexOf('node "$GITHUB_WORKSPACE/scripts/check-export.mjs" "$RUNNER_TEMP/etapp"');
    ok(productCheck > sync.indexOf("rsync -a --delete"), "kontrollen körs på trädet som pushas, efter rsync");
    ok(productCheck >= 0 && productCheck < pushes[0], "produkten kontrolleras före sin push");
    const siteGuard = sync.lastIndexOf("node scripts/check-bundle.mjs");
    const siteTests = sync.indexOf('node --test "tests/**/*.test.mjs"');
    ok(siteGuard > pushes[0] && siteGuard < pushes[1] && siteTests > pushes[0] && siteTests < pushes[1],
      "och sajtens vakt och svit körs före sajtens push");
  }

  group("produktens deploy klonar privata källor");
  {
    // The product's pages.yml cloned with a bare `git clone https://github.com/$repo` while
    // setting GH_TOKEN, which git never reads; and the built-in GITHUB_TOKEN cannot read another
    // repo anyway. So a private source failed the whole run with a generic auth error. This runs
    // the generated step itself, in bash, against a stub git that records what it was given.
    const { execFileSync } = await import("node:child_process");
    const { mkdtemp, mkdir, rm, writeFile, readFile: rf, chmod } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const tmp = await mkdtemp(tmpdir() + "/pages-");
    try {
      execFileSync(process.execPath, [ROOT + "scripts/export-product.mjs", tmp + "/out"], { stdio: "ignore" });
      const yml = await rf(tmp + "/out/.github/workflows/pages.yml", "utf8");
      const lines = yml.split("\n");
      const at = lines.findIndex((l) => /name: Clone source repos/.test(l));
      const from = lines.findIndex((l, i) => i > at && /^\s+run: \|\s*$/.test(l)) + 1;
      // A block scalar ends, as YAML ends it, at the first non-blank line indented less than
      // its body — a comment above the next step included.
      const to = lines.findIndex((l, i) => i > from && l.trim() && !/^\s{10}/.test(l));
      const script = lines.slice(from, to).map((l) => l.slice(10)).join("\n");
      ok(at >= 0 && from > at && to > from, "klonsteget hittas i pages.yml");

      // The stub: logs its argv (one per line, a blank line between calls), refuses
      // acme/private unless it was handed an Authorization header, and refuses any call that
      // carries EXPIRED_HEADER, as GitHub answers 401 to a bad token even on a public repo.
      await mkdir(tmp + "/bin");
      await writeFile(tmp + "/bin/git", `#!/usr/bin/env bash
printf '%s\\n' "$@" >> "$GIT_LOG"; echo >> "$GIT_LOG"
case "$*" in *"\${EXPIRED_HEADER:-__unset__}"*) exit 128;; esac
case "$*" in *acme/private*) case "$*" in *AUTHORIZATION*) ;; *) exit 128;; esac;; esac
mkdir -p "\${@: -1}"
`);
      await chmod(tmp + "/bin/git", 0o755);
      // And curl, for the token check: 401 for the expired token, 200 for anything else.
      await writeFile(tmp + "/bin/curl", `#!/usr/bin/env bash
case "$*" in *"\${EXPIRED_RAW:-__unset__}"*) printf 401;; *) printf 200;; esac
`);
      await chmod(tmp + "/bin/curl", 0o755);
      await writeFile(tmp + "/out/sources.json", JSON.stringify({ sources: [
        { repo: "acme/private", adapter: "pucks" }, { repo: "acme/public", adapter: "pucks" },
      ] }));
      const runStep = async (token, expired = "", expiredRaw = "") => {
        const log = tmp + `/git-${token.trim() || "none"}.log`;
        const output = tmp + `/out-${token.trim() || "none"}.txt`;
        await writeFile(log, "");
        await writeFile(output, "");
        let out, died = false;
        try {
          out = execFileSync("bash", ["-c", script], {
            cwd: tmp + "/out", encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
            env: { PATH: tmp + "/bin:" + process.env.PATH, RUNNER_TEMP: tmp + "/rt-" + (token || "none"), GIT_LOG: log, SOURCES_TOKEN: token, EXPIRED_HEADER: expired, EXPIRED_RAW: expiredRaw, GITHUB_OUTPUT: output },
          });
        } catch (e) { out = String(e.stdout || ""); died = true; }
        return { out, died, tokenOk: (await rf(output, "utf8")).match(/token_ok=(\w+)/)?.[1],
          calls: (await rf(log, "utf8")).split("\n\n").filter(Boolean).map((c) => c.split("\n")) };
      };

      const withToken = await runStep("s3cret-token");
      ok(!withToken.died, "steget går igenom med SOURCES_TOKEN");
      const header = "http.https://github.com/.extraheader=AUTHORIZATION: basic " + Buffer.from("x-access-token:s3cret-token").toString("base64");
      ok(withToken.calls.length >= 2 && withToken.calls.every((c) => c.includes(header)),
        "med SOURCES_TOKEN får varje klon en Authorization-header");
      ok(withToken.calls.every((c) => c.every((a) => !/^https:\/\//.test(a) || !a.includes("s3cret"))),
        "och token står aldrig i URL:en");
      ok(!/Could not clone/.test(withToken.out), "så den privata källan klonas");

      ok(withToken.out.includes("::add-mask::" + Buffer.from("x-access-token:s3cret-token").toString("base64")),
        "och headerns kodade form maskeras också");

      // Without a token the run still fails — a board published with a project missing is
      // worse than the last good one, and nothing here compares against what was live — but
      // only after every source is tried, and with a message that names the fix.
      const without = await runStep("");
      ok(without.died, "utan token stoppas körningen, så tavlan står kvar på senaste goda deploy");
      ok(without.calls.every((c) => !c.some((a) => /AUTHORIZATION/.test(a))), "utan token skickas ingen header");
      ok(/::error::Could not clone acme\/private\. A private source needs a SOURCES_TOKEN secret/.test(without.out),
        "och felet säger vad som saknas");
      ok(without.calls.some((c) => c.some((a) => a.includes("acme/public"))), "efter att alla källor har provats");

      // An expired token: GitHub refuses it even for a public repo. The public source must still
      // be cloned (anonymously), and the error must name an expired token as a cause.
      const bad = Buffer.from("x-access-token:old-token").toString("base64");
      const expired = await runStep("old-token", bad, "old-token");
      // The harvest reads issues with the same token; a refused one must not be handed on,
      // or every linked issue's state is erased from the board.
      eq(expired.tokenOk, "false", "en utgången token lämnas inte vidare till skörden (token_ok=false)");
      ok(/::warning::SOURCES_TOKEN was refused/.test(expired.out), "och det sägs i en varning");
      eq(withToken.tokenOk, "true", "en fungerande token lämnas vidare (token_ok=true)");
      ok(expired.calls.some((c) => c.some((a) => a.includes("acme/public")) && !c.some((a) => /AUTHORIZATION/.test(a))),
        "en utgången token: den publika källan klonas ändå, utan header");
      ok(!/Could not clone acme\/public/.test(expired.out), "och räknas inte som trasig");
      ok(/Could not clone acme\/private\..*has not expired/.test(expired.out), "felet nämner att token kan ha gått ut");
      // A trailing newline, as a pasted secret can carry, is not part of the token.
      const pasted = await runStep("s3cret-token\n");
      ok(pasted.calls.some((c) => c.includes(header)), "en token med radbrytning på slutet ger samma header");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }

  group("speglingen varnar när etapps arbetsflöde glider isär");
  {
    // The mirror cannot carry workflows, so a fix to the generated clone step reached only new
    // exports while etapp kept the old one. check-workflow-drift compares the two steps' commands.
    const { cloneStep, drift } = await import("../scripts/check-workflow-drift.mjs");
    const { execFileSync } = await import("node:child_process");
    const { mkdtemp, rm, readFile: rf } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const tmp = await mkdtemp(tmpdir() + "/drift-");
    try {
      execFileSync(process.execPath, [ROOT + "scripts/export-product.mjs", tmp], { stdio: "ignore" });
      const gen = await rf(tmp + "/.github/workflows/pages.yml", "utf8");
      ok(/SOURCES_TOKEN/.test(cloneStep(gen) || ""), "klonsteget läses ut ur den genererade pages.yml");
      eq(drift(gen, gen), null, "samma steg är ingen glidning");
      const reworded = gen.replace("# The token goes in a header", "# Reworded: the token goes in a header");
      eq(drift(gen, reworded), null, "en omformulerad kommentar är ingen glidning");
      // The step etapp ran before this change: a bare clone with GH_TOKEN.
      const old = gen.replace(/run: \|\n[\s\S]*?(?=\n\s{6}- name: Harvest)/, `run: |
          set -euo pipefail
          git clone --filter=blob:none "https://github.com/$repo" "$RUNNER_TEMP/sources/$repo"
`);
      ok(drift(gen, old) && /differs/.test(drift(gen, old)), "den gamla nakna klonen är glidning");
      ok(/differs/.test(drift(gen, "name: x\n") || ""), "ett helt annat arbetsflöde är glidning");
      ok(/no such workflow/.test(drift(gen, "") || ""), "och ett som saknas sägs ut");
      // The commands can match while the step's env is still the old GH_TOKEN, and then a
      // private source fails with the secret set.
      const oldEnv = gen.replace("SOURCES_TOKEN: ${{ secrets.SOURCES_TOKEN }}", "GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}");
      ok(oldEnv !== gen && /differs/.test(drift(gen, oldEnv) || ""), "ett steg med gammal env är glidning");
      const noIssueToken = gen.replace(/\n\s+GITHUB_TOKEN: \$\{\{ steps\.clone\.outputs\.token_ok[^\n]*/, "");
      ok(noIssueToken !== gen && /"Harvest" step differs/.test(drift(gen, noIssueToken) || ""), "och en skörd utan token för ärenden också");
      eq(drift(gen, gen.replace(/\n/g, "\r\n")), null, "CRLF är ingen glidning");
      // Not only the clone: any step. etapp's check.yml ran scripts the mirror had deleted,
      // and a step-scoped comparison would never have seen it.
      const otherStep = gen.replace("run: node scripts/harvest.mjs", "run: node scripts/harvest-old.mjs");
      ok(otherStep !== gen && /"Harvest" step differs/.test(drift(gen, otherStep) || ""), "en ändring i vilket steg som helst är glidning");
      // The product gets a gate of its own, written here like pages.yml, and both are compared.
      const check = await rf(tmp + "/.github/workflows/check.yml", "utf8");
      ok(/node scripts\/check-bundle\.mjs/.test(check) && /node --check/.test(check), "produkten får en egen check.yml med syntax och vakt");
      const scripts = [...check.matchAll(/node (scripts\/[\w.-]+\.m?js)/g)].map((m) => m[1]);
      const { existsSync } = await import("node:fs");
      eq(scripts.filter((f) => !existsSync(tmp + "/" + f)), [], `check.yml kör bara skript som exporteras: ${JSON.stringify(scripts)}`);
      // The gate parses only what git tracks: not .git, not node_modules, not sources a local
      // harvest cloned.
      ok(/git ls-files -z -- '\*\.js' '\*\.mjs'/.test(check) && !/find \./.test(check), "grinden syntaxkontrollerar bara spårade filer");
      // Indentation is meaning in YAML: a line moved out of a step's env is drift.
      const moved = gen.replace("          ROADMAP_LOCAL_ROOT:", "        ROADMAP_LOCAL_ROOT:");
      ok(moved !== gen && drift(gen, moved), "ändrad indrag är glidning");
      eq(drift(gen, gen.replace(/\n/g, "  \n")), null, "blanksteg i radslut är ingen glidning");
      // Without the committed snapshot, the quiet-source check needs the live board to compare
      // against; the product reads it from where Pages publishes it.
      ok(/ROADMAP_PREVIOUS_URL: \$\{\{ steps\.pages\.outputs\.base_url/.test(gen) && /uses: actions\/configure-pages@v5\n\s+continue-on-error: true/.test(gen),
        "skörden jämför mot den publicerade tavlan, och tål att Pages ännu är avslaget");
      const readme = await rf(tmp + "/README.md", "utf8");
      ok(/npm run harvest\` first/.test(readme), "README:ns Cloudflare-väg skördar före deploy");
      ok(/"name": "my-etapp"/.test(await rf(tmp + "/wrangler.jsonc", "utf8")),
        "produktens Worker heter inte etapp, som sajtens gör, så en deploy från en klon skriver inte över den");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
    const sync = await readFile(ROOT + ".github/workflows/sync-product.yml", "utf8");
    ok(/for wf in pages\.yml check\.yml; do/.test(sync), "speglingen jämför både pages.yml och check.yml");
    const at = sync.indexOf("node scripts/check-workflow-drift.mjs");
    ok(at > sync.indexOf("git clone --filter=blob:none") && at < sync.indexOf("rsync -a --delete"),
      "speglingen jämför efter att etapp klonats, före rsync");
  }
}
