// The harvester, which had no test at all until a change to the rollup went in wrong.
//
// That gap is worth naming: `resolveHierarchy` decides `parentRef`, `children`,
// `progress` and half the signals, and every board test reads a *fixture* payload —
// so the code that produces the real one was measured only by looking at the board
// afterwards. This file runs the actual script over a small repo of real markdown and
// reads what it wrote. No browser; it ignores the context the runner hands it.
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { group, eq, ok } from "./assert.mjs";

const exec = promisify(execFile);
const ROOT = fileURLToPath(new URL("..", import.meta.url));

// One puck, as a file. Written rather than templated into a payload, because the point
// of this file is that the frontmatter reader, the adapter and the hierarchy resolver
// all run for real.
const puck = (o) => {
  const fm = ["---", `title: ${o.title || o.slug}`, `status: ${o.status || "next"}`,
    `updated: ${o.updated || "2026-09-01"}`];
  if (o.created) fm.push(`created: ${o.created}`);
  if (o.parent) fm.push(`parent: ${o.parent}`);
  if (o.order != null) fm.push(`order: ${o.order}`);
  if (o.issue != null) fm.push(`issue: ${o.issue}`);
  if (o.depends) fm.push(`depends: [${o.depends.join(", ")}]`);
  fm.push("---", "", "Body.", "");
  return fm.join("\n");
};

// A repo on disk plus the config that points the harvester at it, then the script
// itself. `ROADMAP_ROOT` keeps every written file inside the temp dir, so the run
// cannot touch this checkout's own `data/`.
async function harvest(pucks, prev, opts = {}) {
  const dir = await mkdtemp(join(tmpdir(), "roadmap-harvest-"));
  const repo = join(dir, "local", "demo");
  await mkdir(join(repo, "roadmap"), { recursive: true });
  await mkdir(join(dir, "root", "data"), { recursive: true });
  for (const p of pucks) {
    // `folder: true` writes the other legal spelling, roadmap/<slug>/README.md.
    if (p.folder) {
      await mkdir(join(repo, "roadmap", p.slug), { recursive: true });
      await writeFile(join(repo, "roadmap", p.slug, "README.md"), puck(p));
    } else await writeFile(join(repo, "roadmap", p.slug + ".md"), puck(p));
  }
  await writeFile(join(dir, "root", "sources.json"), JSON.stringify({
    defaultBranch: "main",
    sources: [{ repo: "acme/demo", name: "Demo", color: "#4a8580", adapter: "pucks", path: "roadmap" }]
      // A second, empty source, only when a previous run is given: the guard under
      // test is about *one* source going quiet while the others still answer.
      .concat(prev ? [{ repo: "acme/tyst", name: "Tyst", color: "#806040", adapter: opts.tystAdapter || "pucks", path: "roadmap" }] : []),
  }));
  if (prev) await mkdir(join(dir, "local", "tyst", "roadmap"), { recursive: true });
  await writeFile(join(dir, "root", "board.config.json"), JSON.stringify({ title: "T" }));
  if (prev && opts.prevOnDisk !== false) await writeFile(join(dir, "root", "data", "roadmap.json"), JSON.stringify(prev));
  await exec("node", [join(ROOT, "scripts", "harvest.mjs")], {
    env: { ...process.env, ROADMAP_ROOT: join(dir, "root"), ROADMAP_LOCAL_ROOT: join(dir, "local"), ...(opts.env || {}) },
  });
  const data = JSON.parse(await readFile(join(dir, "root", "data", "roadmap.json"), "utf8"));
  await rm(dir, { recursive: true, force: true });
  const by = {};
  data.items.forEach((i) => { by[i.slug] = i; });
  Object.defineProperty(by, "sources", { value: data.sources }); // not a slug
  return by;
}

export async function run() {
  group("rollupen räknar direkta barn, och komponerar");
  {
    // farfar → far → två barnbarn, plus ett direkt barn till farfar.
    const by = await harvest([
      { slug: "rot", status: "now" },
      { slug: "direkt", status: "done", parent: "rot" },
      { slug: "mitten", status: "next", parent: "rot" },
      { slug: "barnbarn-a", status: "done", parent: "mitten" },
      { slug: "barnbarn-b", status: "next", parent: "mitten" },
    ]);
    // Talet ska gå att härleda ur raderna under det. Roten har två delar och en av dem
    // är klar. Att räkna hela underträdet gav `2/4` — en nämnare som inte finns någonstans
    // på sidan, eftersom `Contains` listar direkta medlemmar: brickan stod över en lista
    // den var oense med.
    eq(by.rot.progress, { done: 1, total: 2 },
      `roten räknar sina två direkta delar: ${JSON.stringify(by.rot.progress)}`);
    eq(by.mitten.progress, { done: 1, total: 2 },
      "och mellannoden svarar för sina egna två — samma fråga, en nivå ner");
    eq(by["barnbarn-a"].progress, null, "ett löv har ingen rollup alls");

    eq(by.rot.children.length, 2, "children är de direkta barnen — relationen filen skriver");
    eq(by.mitten.parentRef, "demo/rot", "och kedjan upp är löst");
  }

  group("rollup-driften landar på den puck vars eget påstående är falskt");
  {
    // `rot done → mitten done → barnbarn next`. Mitten ljuger: den säger sig klar med ett
    // öppet barn. Roten gör det inte — den sa att dess enda del var klar, och den delen
    // säger det själv. Ett underträdsmått flaggar bägge, alltså roten för en lögn den
    // aldrig yttrade, och det var den mätningen som fällde försöket.
    const by = await harvest([
      { slug: "rot", status: "done" },
      { slug: "mitten", status: "done", parent: "rot" },
      { slug: "barnbarn", status: "next", parent: "mitten" },
    ]);
    const typer = (s) => (by[s].signals || []).map((x) => x.type);
    ok(typer("mitten").indexOf("rollup-open") !== -1,
      `mitten flaggas: den säger done med ett öppet barn: ${JSON.stringify(typer("mitten"))}`);
    ok(typer("rot").indexOf("rollup-open") === -1,
      `roten flaggas inte — dess enda del säger sig klar: ${JSON.stringify(typer("rot"))}`);
    eq(by.rot.progress, { done: 1, total: 1 }, "och siffran säger varför");
  }

  group("en cykel kapas och räknas inte");
  {
    // `a → b → a`. Länken som sluter loopen kapas, så resten av trädet löser sig.
    const by = await harvest([
      { slug: "a", parent: "b" },
      { slug: "b", parent: "a" },
      { slug: "fri" },
    ]);
    const cyklade = ["a", "b"].filter((s) => (by[s].signals || []).some((x) => x.type === "parent-cycle"));
    ok(cyklade.length > 0, `cykeln flaggas: ${JSON.stringify(cyklade)}`);
    ok(by.a.progress == null || by.a.progress.total < 3, "och ingen rollup räknar sig själv runt loopen");
  }

  group("ett värde som inte går att läsa blir frånvarande, inte fel");
  {
    // `order: high` was NaN, and a NaN comparand made the sort reorder *other* pucks
    // depending on arrival order. `issue: #123` became a request for `/issues/NaN`.
    const by = await harvest([
      { slug: "skrap", order: "high", issue: "'#123'" },
      { slug: "forsta", order: 10 },
      { slug: "andra", order: 20 },
    ]);
    eq(by.skrap.order, null, "en ordning som inte är ett tal är ingen ordning");
    eq(by.skrap.issue, null, "och en issue som inte är ett tal är ingen issue");
    eq(by.forsta.order, 10, "medan riktiga tal står kvar");
    const by2 = await harvest([{ slug: "hex", issue: "0x10", order: "' '" }]);
    eq(by2.hex.issue, null, "en issue i hex pekar inte på #16");
    eq(by2.hex.order, null, "och en blank ordning är ingen ordning, inte 0");
  }

  group("en källa som tystnar publiceras inte som tom");
  {
    // One source answering zero pucks, where it had some last run, republished the
    // board without that repo — every cross-repo reference into it then flagged as
    // missing. A 404 and a missing directory both arrive as a clean `[]`, so the test
    // is the count, not an error.
    // It is recorded as that source's error, not thrown: this instance never commits
    // `data/`, so "the previous run" is a frozen snapshot, and a throw would stop every
    // deploy for good the day a source emptied its roadmap. `pr-preview.yml` fails the
    // gate on a source error; the board still deploys with the sources that answered.
    const tyst = await harvest([{ slug: "kvar" }], { sources: [{ repo: "acme/tyst", count: 3 }], items: [] });
    const fel = (tyst.sources.find((s) => s.repo === "acme/tyst") || {}).error;
    ok(/no pucks/.test(fel || ""),
      `en källa som gått från 3 till 0 bär ett fel i stället för att tyst bli tom: ${JSON.stringify(fel)}`);
    ok(tyst.kvar, "och resten av tavlan skördas ändå");
    const by = await harvest([{ slug: "kvar" }], { sources: [{ repo: "acme/tyst", count: 0 }], items: [] });
    ok(!(by.sources.find((s) => s.repo === "acme/tyst") || {}).error,
      "en källa som var tom redan förra gången får vara tom utan fel");
    ok(by.kvar, "men en källa som var tom redan förra gången får vara tom");
  }

  group("en referens är en referens, hur den än stavas");
  {
    // `auth` and `acme/demo#auth`, written from inside acme/demo, name the same puck.
    // Both derivations counted them as two blockers. From tor2dbear/etapp #8.
    const by = await harvest([
      { slug: "auth", status: "next" },
      { slug: "ui", depends: ["auth", "acme/demo#auth"] },
    ]);
    eq(by.ui.blockedBy.length, 1, `en blockerare, inte två: ${JSON.stringify(by.ui.blockedBy)}`);
    eq((by.auth.blocks || []).length, 1, `och den blockerar en puck en gång: ${JSON.stringify(by.auth.blocks)}`);
  }

  group("varje puck i en beroendeloop flaggas");
  {
    // The walk flagged only the path that closed a loop, so a puck reached by a second
    // route waited for itself unflagged. Here the walk closes a → b → a first and is done
    // with b; c then reaches b, already finished, so the old walk never saw that
    // c → b → a → c is a loop too.
    const by = await harvest([
      { slug: "a", depends: ["b", "c"] },
      { slug: "b", depends: ["a"] },
      { slug: "c", depends: ["b"] },
      { slug: "fri", depends: ["a"] },
    ]);
    const loop = (x) => (by[x].signals || []).some((g) => g.type === "dependency-cycle");
    eq(["a", "b", "c"].filter(loop), ["a", "b", "c"], "alla tre i loopen flaggas");
    ok(!loop("fri"), "men den som bara väntar på loopen är inte med i den");
  }

  group("en slugg som två filer gör anspråk på");
  {
    // `foo.md` and `foo/README.md` both spell `foo`. The reader took whichever the
    // listing gave first, so a puck depending on it could flip between ready and blocked.
    const by = await harvest([
      { slug: "foo", status: "done", title: "platt" },
      { slug: "foo", status: "next", title: "mapp", folder: true },
      { slug: "ui", depends: ["foo"] },
    ]);
    eq(by.foo.title, "platt", "den platta filen är pucken, varje gång");
    ok((by.foo.signals || []).some((g) => g.type === "slug-duplicate"), "och den säger att en annan fil gör anspråk på samma slugg");
    eq(by.foo.shadowed, ["roadmap/foo/README.md"], "och vilken");
    eq(by.ui.blockedBy, [], "så beroendet läses mot den platta, som är klar");
  }

  group("förra skörden läses från den publicerade tavlan när den finns");
  {
    // The committed data/ is a snapshot from August, so sources added since were never
    // covered by the quiet-source check. With ROADMAP_PREVIOUS_URL the live payload is
    // what "last time" means.
    const live = { generatedAt: "2026-12-15T05:00:00.000Z", sources: [{ repo: "acme/tyst", count: 4 }], items: [] };
    const server = createServer((req, res) => {
      if (req.url === "/data/roadmap.json") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(live)); }
      else { res.writeHead(404); res.end(); }
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const tom = { sources: [{ repo: "acme/tyst", count: 0 }], items: [] }; // on disk: says nothing
    const via = await harvest([{ slug: "kvar" }], tom, { env: { ROADMAP_PREVIOUS_URL: base + "/data/roadmap.json" } });
    ok(/no pucks/.test((via.sources.find((s) => s.repo === "acme/tyst") || {}).error || ""),
      "en källa som den publicerade tavlan hade puckar från, och som nu är tom, flaggas");
    // And the flag outlives the deploy that raised it: that deploy served the source at
    // 0, so without the carried count the next run had nothing to compare against.
    const flaggad = via.sources.find((s) => s.repo === "acme/tyst");
    live.sources = [flaggad];
    const nästa = await harvest([{ slug: "kvar" }], tom, { env: { ROADMAP_PREVIOUS_URL: base + "/data/roadmap.json" } });
    ok(/no pucks/.test((nästa.sources.find((s) => s.repo === "acme/tyst") || {}).error || ""),
      `och flaggan står kvar nästa timme, när tavlan redan visar källan som tom: ${JSON.stringify(flaggad)}`);
    // A run where the source threw keeps the count too, so a clean zero after it is
    // still compared with what the source once had. Found by Codex on #76.
    const kastar = await harvest([{ slug: "kvar" }], tom, { tystAdapter: "finns-inte", env: { ROADMAP_PREVIOUS_URL: base + "/data/roadmap.json" } });
    const kastade = kastar.sources.find((s) => s.repo === "acme/tyst");
    ok(kastade.error && !/no pucks/.test(kastade.error) && kastade.lastSeen === 4,
      `en källa som kastar behåller sitt eget fel och bär antalet vidare: ${JSON.stringify(kastade)}`);
    live.sources = [kastade];
    const sedan = await harvest([{ slug: "kvar" }], tom, { env: { ROADMAP_PREVIOUS_URL: base + "/data/roadmap.json" } });
    ok(/no pucks/.test((sedan.sources.find((s) => s.repo === "acme/tyst") || {}).error || ""),
      "och en tyst nolla efteråt flaggas fortfarande");
    const fel = await harvest([{ slug: "kvar" }], tom, { env: { ROADMAP_PREVIOUS_URL: base + "/saknas.json" } });
    ok(fel.kvar && !(fel.sources.find((s) => s.repo === "acme/tyst") || {}).error,
      "och när den inte går att läsa faller skörden tillbaka på filen, utan att stanna");
    server.close();
  }

  group("varje källa säger var dess puckar bor");
  {
    // The board creates a puck from this; it used to guess the directory from the repo's
    // first puck, and a folder puck first sent new files where nothing reads them.
    const by = await harvest([{ slug: "x" }]);
    const källa = by.sources.find((s) => s.repo === "acme/demo") || {};
    eq([källa.path, källa.branch], ["roadmap", "main"], "mapp och gren följer med i payloaden");
    // A checklist reads one file; that is not a directory to create pucks in.
    const med = await harvest([{ slug: "x" }], { items: [], sources: [] }, { tystAdapter: "checklist" });
    const lista = med.sources.find((s) => s.repo === "acme/tyst") || {};
    eq(lista.path, null, "en checklist-källa har ingen puckmapp");
  }

  group("ett datum som inte är ett datum är inget datum");
  {
    // `updated` och `created` jämförs som strängar. Ett handskrivet `3 nov 2026` sorterades
    // efter varje ISO-datum — tavlans senast ändrade puck — och räknades aldrig som inaktuellt.
    const by = await harvest([
      { slug: "fel", updated: "3 nov 2026", created: "igår" },
      { slug: "rätt", updated: "2026-11-03", created: "2026-10-01" },
    ]);
    eq([by.fel.updated, by.rätt.updated], ["", "2026-11-03"], "ett felstavat updated blir inget, ett riktigt står kvar");
    ok(by.fel.created !== "igår", `ett felstavat created ersätts (av git, eller inget): ${by.fel.created}`);
    eq(by.rätt.created, "2026-10-01", "ett riktigt created står kvar");
  }
}
