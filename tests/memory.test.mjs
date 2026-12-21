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
}
