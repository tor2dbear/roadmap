// Where a view's display lives: the URL, the view's memory, saved views, the theme.
// Findings from the review of the view's shape, each with a check that fails on the old code.
import { PAYLOAD } from "./data.mjs";
import { group, eq, ok } from "./assert.mjs";

const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("roadmap-display") || "null"));
async function closeSurfaces(p) {
  for (let i = 0; i < 3 && await p.locator(".pop, .sheet").count(); i++) {
    await p.keyboard.press("Escape");
    await p.waitForTimeout(150);
  }
}
async function choose(p, field, value) {
  await p.locator("#displayBtn").click();
  await p.waitForSelector(".pop, .sheet");
  await p.locator(".pop, .sheet").getByText(field, { exact: true }).click();
  await p.locator(".pop, .sheet").getByText(value, { exact: true }).first().click();
  await p.waitForTimeout(250);
  await closeSurfaces(p);
}
const nav = async (p, name) => {
  await p.locator("#sidebar").getByRole("button", { name: new RegExp("^" + name) }).first().click();
  await p.waitForTimeout(250);
};

export async function run({ open, origin, browser }) {
  group("två flikar raderar inte varandras vyminne");
  {
    // The store was cached at load and written back whole: tab B's knob in Ready erased the
    // grouping tab A had just stored for All pucks.
    const ctx = await (await browser()).newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.route("**/data/roadmap.js", (r) => r.fulfill({ contentType: "text/javascript", body: "window.__ROADMAP__ = " + JSON.stringify(PAYLOAD) + ";" }));
    const a = await ctx.newPage();
    await a.goto(origin + "/index.html");
    const b = await ctx.newPage();
    await b.goto(origin + "/index.html?view=ready");
    await a.waitForTimeout(500);
    await choose(a, "Grouping", "Repo");
    await choose(b, "Grouping", "Priority");
    const s = await store(b);
    eq([s && s.all && s.all.group, s && s.ready && s.ready.group], ["repo", "priority"], "båda vyernas minne står kvar");
    await ctx.close();
  }

  group("att lämna en sparad vy till standardtavlan ger den inbyggda vyns minne");
  {
    // Reset to default inside a saved view left its board standing, and the next knob stored
    // it as All's whole memory: an archive switched on in All pucks was gone.
    const p = await open("", { token: true, data: (d) => { d.config.views = [{ name: "ByRepo", group: "repo", sort: "title" }]; return d; } });
    await p.evaluate(() => localStorage.setItem("roadmap-display", JSON.stringify({ __v: 2, all: { done: "1" } })));
    await p.reload();
    await p.waitForTimeout(400);
    await nav(p, "ByRepo");
    await p.locator("#displayBtn").click();
    await p.waitForSelector(".pop, .sheet");
    await p.locator(".pop, .sheet").getByText("Reset to default").click();
    await p.waitForTimeout(300);
    await closeSurfaces(p);
    await choose(p, "Grouping", "Agent");
    const s = await store(p);
    eq([s && s.all && s.all.done, s && s.all && s.all.group], ["1", "agent"], "arkivet står kvar i All pucks minne");
    await open.closeAll();
  }

  group("ett eget vyminne gör inte en länk till en sparad vy");
  {
    // Ready set to group by repo by hand matched a saved "Ready by repo"; `?view=ready` then
    // landed in it, and a change offered Update on the shared view instead of being remembered.
    const p = await open("", { token: true, data: (d) => { d.config.views = [{ name: "Ready by repo", view: "ready", group: "repo" }]; return d; } });
    await p.evaluate(() => localStorage.setItem("roadmap-display", JSON.stringify({ __v: 2, ready: { group: "repo" } })));
    await p.goto(p.url().replace(/[?#].*$/, "") + "?view=ready");
    await p.waitForTimeout(400);
    // And again after a reload: the URL then carries the memory's keys (`writeUrl`), so it
    // "names" the saved view's parameters itself.
    await p.reload();
    await p.waitForTimeout(400);
    await choose(p, "Grouping", "Priority");
    const s = await store(p);
    eq(s && s.ready && s.ready.group, "priority", "ändringen minns i Ready");
    const update = await p.evaluate(() => [...document.querySelectorAll("#viewActs button")].filter((b) => /^Update/.test(b.textContent.trim())).length);
    eq(update, 0, "och ingen Update erbjuds på den sparade vyn");
    await open.closeAll();
  }

  group("ett okänt sparat tema används inte");
  {
    for (const v of ["purple", "Dark"]) {
      const p = await open("");
      await p.evaluate((v) => localStorage.setItem("roadmap-theme", v), v);
      await p.reload();
      await p.waitForTimeout(200);
      const s = await p.evaluate(() => ({ theme: document.documentElement.getAttribute("data-theme"), kept: localStorage.getItem("roadmap-theme") }));
      ok(s.theme !== v && s.kept === null, `${v}: tillämpas inte och glöms (${JSON.stringify(s)})`);
      await open.closeAll();
    }
  }

  group("med blockerad lagring minns sessionen fortfarande varje vy");
  {
    // Re-reading before a write fell back to a fresh store when nothing could be read, and
    // erased what the session had kept for the other views.
    const p = await open("");
    await p.addInitScript(() => { Storage.prototype.setItem = function () { throw new DOMException("quota", "QuotaExceededError"); }; });
    await p.reload();
    await p.waitForTimeout(300);
    await choose(p, "Grouping", "Repo");
    await nav(p, "Ready");
    await choose(p, "Grouping", "Priority");
    await nav(p, "All pucks");
    eq(new URL(p.url()).searchParams.get("group"), "repo", "All pucks är fortfarande grupperad på repo");
    await open.closeAll();
  }

  group("en sparad vy som är standardtavlan öppnas som standardtavlan");
  {
    const p = await open("", { data: (d) => { d.config.views = [{ name: "Everything" }]; return d; } });
    await p.evaluate(() => localStorage.setItem("roadmap-display", JSON.stringify({ __v: 2, all: { group: "repo" } })));
    await p.reload();
    await p.waitForTimeout(300);
    await nav(p, "Everything");
    eq(new URL(p.url()).search, "", "inget av All pucks minne läggs över vyn");
    await open.closeAll();
  }

  group("sidomenyns siffror följer tavlan när man lämnar en sparad vy");
  {
    // A guard, not a regression test: the repo counts read the archive from the view's
    // memory (`willShowDone`), so they were right before the `refreshNav` this holds too.
    const p = await open("", { token: true, data: (d) => { d.config.views = [{ name: "ByRepo", group: "repo", sort: "title" }]; return d; } });
    await p.evaluate(() => localStorage.setItem("roadmap-display", JSON.stringify({ __v: 2, all: { done: "1" } })));
    await p.reload();
    await p.waitForTimeout(400);
    await nav(p, "ByRepo");
    await p.locator("#displayBtn").click();
    await p.waitForSelector(".pop, .sheet");
    await p.locator(".pop, .sheet").getByText("Reset to default").click();
    await p.waitForTimeout(300);
    const s = await p.evaluate(() => ({
      cards: document.querySelectorAll("#board [data-id]").length,
      repos: [...document.querySelectorAll(".chip.repo .n")].reduce((n, e) => n + Number(e.textContent), 0),
    }));
    eq(s.repos, s.cards, `repo-raderna räknar det tavlan visar (${JSON.stringify(s)})`);
    await open.closeAll();
  }

  group("en länk som nämner visningen äger hela visningen");
  {
    // The reader's memory filled what a link left out: `?group=repo` from a colleague
    // opened with the reader's own archive and sort under it.
    const p = await open("");
    await p.evaluate(() => localStorage.setItem("roadmap-display", JSON.stringify({ __v: 2, all: { done: "1", sort: "title" } })));
    await p.goto(p.url().replace(/[?#].*$/, "") + "?group=repo");
    await p.waitForTimeout(400);
    const s = await p.evaluate(() => ({
      url: location.search,
      archived: [...document.querySelectorAll("#board [data-id]")].filter((e) => window.__ROADMAP__.items.find((i) => i.id === e.dataset.id).status === "done").length,
    }));
    eq(s, { url: "?group=repo", archived: 0 }, "samma tavla som avsändaren: bara gruppering, inget arkiv");
    // A place — no display key — still opens as the reader left it.
    await p.goto(p.url().replace(/[?#].*$/, ""));
    await p.waitForTimeout(400);
    ok(/done=1/.test(await p.evaluate(() => location.search)), "en länk utan visning öppnar ens eget minne");
    eq((await store(p)).all, { done: "1", sort: "title" }, "och att bara titta skrev ingenting");
    await open.closeAll();
  }

  group("vad en visningslänk äger avgörs av vad den ändrar");
  {
    const seeded = async (q) => {
      const p = await open("");
      await p.evaluate(() => localStorage.setItem("roadmap-display", JSON.stringify({ __v: 2, all: { done: "1", sort: "title" } })));
      await p.goto(p.url().replace(/[?#].*$/, "") + q);
      await p.waitForTimeout(400);
      return p;
    };
    // A key that changes nothing is rewritten away; its reload got the memory back, so the
    // first open must get it too.
    for (const q of ["?sort=bogus", "?group=status", "?layout=list"]) {
      const p = await seeded(q);
      ok(/done=1/.test(await p.evaluate(() => location.search)), `${q}: läsarens eget minne gäller`);
      await open.closeAll();
    }
    // The pressed row counts with the board in front of you.
    const p = await seeded("?group=repo");
    const s = await p.evaluate(() => ({
      cards: document.querySelectorAll("#board [data-id]").length,
      row: Number((document.querySelector(".focusbtn.focus-all .focus-n") || {}).textContent),
    }));
    eq(s.row, s.cards, `All pucks-raden räknar tavlan (${JSON.stringify(s)})`);
    // …but a repo row counts where a click takes you, which restores the memory (Codex, #89).
    const alphaHere = await p.evaluate(() => (document.querySelector('.chip.repo[data-repo="acme/alpha"] .n') || {}).textContent);
    const q = await open("");
    await q.evaluate(() => localStorage.setItem("roadmap-display", JSON.stringify({ __v: 2, all: { done: "1", sort: "title" } })));
    await q.reload();
    await q.waitForTimeout(400);
    const alphaThere = await q.evaluate(() => (document.querySelector('.chip.repo[data-repo="acme/alpha"] .n') || {}).textContent);
    eq(alphaHere, alphaThere, "repo-raden räknar som klicket visar, med arkivet ur minnet");
    // A knob on a display link adopts the link's board — documented, not merged.
    await choose(p, "Grouping", "Agent");
    eq((await store(p)).all, { group: "agent" }, "en ratt på länken tar länkens tavla som minne");
    await open.closeAll();
  }

  group("i en plats räknar ingen inbyggd rad med tavlans arkiv");
  {
    // No built-in row is pressed inside a place, so All pucks counts where its click goes:
    // the memory's archive (Codex, #89).
    const p = await open("");
    await p.evaluate(() => localStorage.setItem("roadmap-display", JSON.stringify({ __v: 2, all: { done: "1" } })));
    const count = () => p.evaluate(() => (document.querySelector(".focusbtn.focus-all .focus-n") || {}).textContent);
    await p.reload();
    await p.waitForTimeout(400);
    const there = await count();
    await p.goto(p.url().replace(/[?#].*$/, "") + "?q=" + encodeURIComponent("repo:acme/alpha") + "&group=repo");
    await p.waitForTimeout(400);
    eq(await count(), there, "All pucks räknar som klicket visar");
    await open.closeAll();
  }
}
