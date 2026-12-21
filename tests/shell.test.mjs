// The shell around the board: the URL, saved views, Sync now, boot and the mobile drawer.
// Findings from the shell review, each with a check that fails on the old code.
import { group, eq, ok } from "./assert.mjs";
import { githubStub } from "./fixture.mjs";

// board.config.json as GitHub holds it: a file whose sha counts up, and a 409 for a write
// against a sha that no longer holds — the other tab's reality.
function configStub(init) {
  let file = JSON.stringify(init, null, 2) + "\n", sha = 1;
  const answers = [];
  return {
    get file() { return JSON.parse(file); },
    answers,
    async handler(route) {
      const req = route.request();
      if (new URL(req.url()).pathname.endsWith("/contents/board.config.json")) {
        if (req.method() === "PUT") {
          const b = JSON.parse(req.postData());
          await new Promise((r) => setTimeout(r, 200));
          if (b.sha !== "s" + sha) { answers.push(409); return route.fulfill({ status: 409, contentType: "application/json", body: "{}" }); }
          file = Buffer.from(b.content, "base64").toString(); sha++; answers.push(201);
          return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ content: { sha: "s" + sha } }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "s" + sha, content: Buffer.from(file).toString("base64") }) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ login: "t", permissions: { push: true } }) });
    },
  };
}
async function saveView(p, name) {
  await p.getByRole("button", { name: /^Save view$/ }).first().click();
  await p.waitForSelector(".inputpop .fp-search");
  await p.fill(".inputpop .fp-search", name);
  await p.keyboard.press("Enter");
}
const toast = (p) => p.evaluate(() => (document.querySelector(".toast") || {}).textContent || "");

export async function run({ open }) {
  group("en sparad vy skrivs in i filens lista, inte över den");
  {
    // The view list was written from the board's copy, up to an hour old, and replaced the
    // file's: a view saved in another tab or a minute ago was deleted by the next save, with
    // "✓ Saved" both times. The file here holds a view the board does not know, and a
    // nameless entry someone is editing by hand.
    const k = configStub({ title: "T", repoUrl: "https://github.com/acme/alpha",
      views: [{ q: "status:now", note: "namnges sen" }, { name: "Annan", q: "priority:low" }] });
    const p = await open("?q=priority%3Ahigh", { token: true, github: k.handler });
    await saveView(p, "Min");
    await p.waitForFunction(() => /✓|✗/.test((document.querySelector(".toast") || {}).textContent || ""), null, { timeout: 8000 });
    eq(k.file.views.map((v) => v.name || "(namnlös)"), ["(namnlös)", "Annan", "Min"], "den nya läggs till, det andra i filen står kvar");
    eq(k.file.title, "T", "och filens övriga nycklar med");
    await open.closeAll();
  }

  group("två snabba Update skriver en gång var, och säger att det gick");
  {
    // Two PUTs on one sha: the second got a 409 and said "✗ … nothing was written" after the
    // first had landed — and called the config file a puck.
    const cfg = { title: "T", repoUrl: "https://github.com/acme/alpha", views: [{ name: "High", q: "priority:high" }] };
    const k = configStub(cfg);
    const p = await open("", { token: true, github: k.handler, data: (d) => { d.config = structuredClone(cfg); return d; } });
    await p.locator("#savedViews .focusbtn").first().click();
    await p.waitForTimeout(300);
    await p.locator("#displayBtn").click();
    await p.waitForSelector(".pop, .sheet");
    await p.locator(".pop, .sheet").getByText("Grouping", { exact: true }).click();
    await p.locator(".pop, .sheet").getByText("Repo", { exact: true }).first().click();
    await p.waitForTimeout(300);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(150);
    await p.locator("#viewActs .fchip-save").dblclick();
    while (k.answers.length < 2) await p.waitForTimeout(100);
    await p.waitForTimeout(300);
    eq(k.answers, [201, 201], "båda skrivningarna går igenom, den andra efter den första");
    ok(/✓/.test(await toast(p)), `och det sista som sägs är att det sparades: ${await toast(p)}`);
    eq(k.file.views.map((v) => [v.name, v.group]), [["High", "repo"]], "vyn uppdateras på sin plats");
    await open.closeAll();
  }

  group("Sync now laddar inte om över en brödtext man skriver");
  {
    // `finishSync` reloaded the page as soon as the run finished. The wait is often spent
    // inside a puck, and a body half written was gone without a word.
    let id = 41, done = false;
    const handler = (route) => {
      const url = new URL(route.request().url());
      const json = (b, st = 200) => route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(b) });
      if (url.pathname.endsWith("/dispatches")) { id++; return route.fulfill({ status: 204, body: "" }); }
      if (url.pathname.endsWith("/runs")) return json({ workflow_runs: [{ id, status: done ? "completed" : "in_progress", conclusion: done ? "success" : null }] });
      return json({ login: "t", permissions: { push: true } });
    };
    const p = await open("#alpha/a-now", { token: true, github: handler, data: (d) => { d.config = { ...d.config, syncWorkflow: "sync.yml" }; return d; } });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.evaluate(() => { window.__stays = true; });
    await p.locator("#syncNow").click();
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    await p.locator(".body-editor").fill("Halvskriven text som inte får försvinna");
    done = true;
    await p.waitForTimeout(6000); // one poll (4 s) and a little more
    const state = await p.evaluate(() => ({ stays: window.__stays === true, text: (document.querySelector(".body-editor") || {}).value || null }));
    eq(state, { stays: true, text: "Halvskriven text som inte får försvinna" }, "sidan står kvar och texten med");
    // …and once the edit is over it reloads, as it should.
    await p.locator(".body-edit-actions button", { hasText: /Cancel/ }).click();
    await p.waitForFunction(() => window.__stays === undefined, null, { timeout: 5000 }).catch(() => {});
    ok(await p.evaluate(() => window.__stays === undefined), "när redigeringen stängs laddar sidan om");
    await open.closeAll();
  }

  group("en vik följer inte med till en annan gruppering");
  {
    // `collapsed` was read from the link or the memory whatever grouping its keys belonged
    // to: a folded "Unrouted" under agent stayed in the URL under priority, where no bucket
    // is called that, and lit the Display dot on a board that showed nothing different.
    const p = await open("?layout=list&group=agent");
    await p.locator(".list-group").filter({ hasText: "Unrouted" }).first().locator("button").first().click();
    await p.waitForTimeout(200);
    ok(/collapsed=/.test(await p.evaluate(() => location.search)), "vikningen skrivs i URL:en");
    // A link to the same view with another grouping: the fold comes from the view's memory.
    await p.goto(p.url().replace(/\?.*$/, "?layout=list&group=priority"));
    await p.waitForTimeout(300);
    const state = await p.evaluate(() => ({ url: location.search, shut: document.querySelectorAll(".list-group.shut").length }));
    ok(!/collapsed=/.test(state.url) && state.shut === 0, `ingen vik under priority: ${JSON.stringify(state)}`);
    await open.closeAll();
  }

  group("nycklar som inte namnger någon grupp släpps, och pricken säger default");
  {
    for (const q of ["?layout=list&collapsed=bogus", "?view=inbox&group=repo", "?view=ready&done=1", "?layout=list&empty=0"]) {
      const p = await open(q);
      await p.waitForTimeout(200);
      const state = await p.evaluate(() => ({ url: location.search, dot: !document.getElementById("displayDot").hidden }));
      eq(state.dot, false, `${q}: Display-pricken är släckt (${JSON.stringify(state)})`);
      if (/bogus/.test(q)) ok(!/collapsed/.test(state.url), `${q}: den okända nyckeln står inte kvar i URL:en`);
      await open.closeAll();
    }
  }

  group("Tillbaka efter sidomenyn ritar tavlan om");
  {
    // popstate read only the hash: Back from Ready (via an open puck) gave the "All pucks"
    // URL over the Ready board, until a reload.
    const p = await open("");
    await p.locator('.card[data-id="alpha/a-now"]').first().click();
    await p.waitForTimeout(300);
    await p.locator(".focusbtn.focus-ready").click();
    await p.waitForTimeout(300);
    await p.goBack();
    await p.waitForTimeout(400);
    const state = await p.evaluate(() => ({ url: location.search, title: document.getElementById("viewTitleBtn").textContent.replace(/\s+/g, " ").trim() }));
    ok(state.url === "" && /^All pucks/.test(state.title), `URL och tavla är överens: ${JSON.stringify(state)}`);
    await open.closeAll();
  }

  group("en sparad vy som laddas om är fortfarande den vyn");
  {
    // `state.fromView` was set only by a click in the sidebar. A reload or a shared link to
    // the view lost it, and a fold was then written into the built-in Ready view's memory.
    const cfg = { title: "T", views: [{ name: "ReadyByRepo", view: "ready", layout: "list", group: "repo" }] };
    const p = await open("?view=ready&layout=list&group=repo", { data: (d) => { d.config = { ...d.config, ...structuredClone(cfg) }; return d; } });
    await p.waitForTimeout(200);
    await p.locator(".list-group").first().locator("button").first().click();
    await p.waitForTimeout(200);
    const state = await p.evaluate(() => ({
      title: document.getElementById("viewTitleBtn").textContent.replace(/\s+/g, " ").trim(),
      ready: (JSON.parse(localStorage.getItem("roadmap-display") || "{}") || {}).ready || null,
    }));
    ok(/ReadyByRepo/.test(state.title) && /edited/i.test(state.title), `rubriken säger att vyn är ändrad: ${state.title}`);
    eq(state.ready, null, "Ready-vyns eget minne rörs inte");
    await open.closeAll();
  }

  group("mobilmenyn: stängd är den utom räckhåll, öppen går den att stänga");
  {
    const p = await open("", { token: true, viewport: { width: 390, height: 844 }, hasTouch: true });
    await p.waitForTimeout(300);
    const closed = await p.evaluate(() => ({ inert: document.getElementById("sidebar").inert, exp: document.getElementById("menuToggle").getAttribute("aria-expanded") }));
    eq(closed, { inert: true, exp: "false" }, "stängd: inert, och knappen säger det");
    await p.locator("#menuToggle").click();
    await p.waitForTimeout(300);
    const opened = await p.evaluate(() => ({ inert: document.getElementById("sidebar").inert, exp: document.getElementById("menuToggle").getAttribute("aria-expanded") }));
    eq(opened, { inert: false, exp: "true" }, "öppen: nåbar, och knappen säger det");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
    const after = await p.evaluate(() => ({ open: document.querySelector(".app").classList.contains("menu-open"), focus: document.activeElement && document.activeElement.id }));
    eq(after, { open: false, focus: "menuToggle" }, "Escape stänger menyn och lämnar fokus på knappen");
    await p.locator("#menuToggle").click();
    await p.waitForTimeout(300);
    await p.locator("#sideNew").click();
    await p.waitForTimeout(300);
    eq(await p.evaluate(() => document.querySelector(".app").classList.contains("menu-open")), false, "New stänger menyn bakom sig");
    await open.closeAll();
  }

  group("en sparad vy som viker en grupp utan puckar just nu är fortfarande sig själv");
  {
    // Folds naming no group were dropped as the link was read — under agent too, where a
    // group with no pucks today is only empty for now. The view folding it then read
    // "(edited)" the moment it opened, and Update offered to write over it.
    const cfg = { views: [{ name: "Spöke", layout: "list", group: "agent", collapsed: "design" }] };
    const p = await open("", { data: (d) => { d.config = { ...d.config, ...structuredClone(cfg) }; return d; } });
    await p.locator("#savedViews .focusbtn").first().click();
    await p.waitForTimeout(300);
    const title = await p.evaluate(() => document.getElementById("viewTitleBtn").textContent.replace(/\s+/g, " ").trim());
    ok(/Spöke/.test(title) && !/edited/i.test(title), `vyn är oförändrad: ${title}`);
    await open.closeAll();
  }

  group("ett filter satt inne i en puck står kvar när pucken stängs");
  {
    // The puck closes with history.back(), and the entry it lands on can hold an older search
    // than the board. Back re-reads the URL now, so the board's own close must not. (Today
    // ⌘K leaves the puck as soon as the filter is set, so this does not fell the old code —
    // it holds the path that exists; see `ownBack` in app.js.)
    const p = await open("");
    await p.locator('.card[data-id="alpha/a-now"]').first().click();
    await p.waitForTimeout(300);
    await p.keyboard.press("Control+k");
    await p.waitForTimeout(200);
    await p.keyboard.type("ui"); // the "#ui Filter" row
    await p.waitForTimeout(300);
    await p.keyboard.press("Enter");
    await p.waitForTimeout(300);
    ok(/q=[^&]*ui/.test(await p.evaluate(() => location.search)), "filtret står i URL:en medan pucken är öppen");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(500);
    const state = await p.evaluate(() => ({ url: location.search, puck: document.body.classList.contains("viewing-puck") }));
    ok(!state.puck && /q=[^&]*ui/.test(state.url), `pucken stängd, filtret kvar: ${JSON.stringify(state)}`);
    await open.closeAll();
  }

  group("Sync now laddar inte om till en skörd som är äldre än en ändring man gjort under tiden");
  {
    // The reload waited for the edit to finish, then loaded the harvest from before it: the
    // puck showed its old text under "✓ Synced". A new puck did not even count as a write,
    // so the reload could also cut it off halfway.
    let id = 41, done = false;
    const gh = githubStub();
    const handler = (route) => {
      const url = new URL(route.request().url());
      const json = (b, st = 200) => route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(b) });
      if (url.pathname.endsWith("/dispatches")) { id++; return route.fulfill({ status: 204, body: "" }); }
      if (url.pathname.endsWith("/runs")) return json({ workflow_runs: [{ id, status: done ? "completed" : "in_progress", conclusion: done ? "success" : null }] });
      return gh.handler(route);
    };
    const p = await open("#alpha/a-parent", { token: true, github: handler, data: (d) => { d.config = { ...d.config, syncWorkflow: "sync.yml" }; return d; } });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.evaluate(() => { window.__stays = true; });
    await p.locator("#syncNow").click();
    await p.locator(".prop-trigger", { hasText: "Add puck" }).click();
    await p.waitForTimeout(250);
    await p.locator(".pick-find input").fill("Mitt i synken");
    await p.waitForTimeout(250);
    await p.locator(".pick-create").click();
    await p.waitForTimeout(600);
    eq(gh.writes.length, 1, "den nya pucken skrivs");
    done = true;
    await p.waitForTimeout(6000);
    eq(await p.evaluate(() => window.__stays === true), true, "sidan laddas inte om");
    ok(/not reloaded/.test(await toast(p)), `och säger varför: ${await toast(p)}`);
    await open.closeAll();
  }

  group("Escape i mobilmenyn över en puck stänger bara menyn");
  {
    const p = await open("#alpha/a-now", { viewport: { width: 390, height: 844 }, hasTouch: true });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.locator("#menuToggle").click();
    await p.waitForTimeout(300);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    const state = await p.evaluate(() => ({ menu: document.querySelector(".app").classList.contains("menu-open"), puck: document.body.classList.contains("viewing-puck") }));
    eq(state, { menu: false, puck: true }, "menyn stängs, pucken står kvar");
    await open.closeAll();
  }

  group("en board.config.json vars views inte är en lista släcker inte tavlan");
  {
    // The file is edited by hand. `"views": {}` threw on `.filter` and drew nothing.
    for (const views of [{}, "oops"]) {
      const errors = [];
      const p = await open("", { data: (d) => { d.config.views = views; return d; } });
      p.on("pageerror", (e) => errors.push(e.message));
      await p.reload();
      await p.waitForTimeout(400);
      const cards = await p.evaluate(() => document.querySelectorAll("#board [data-id]").length);
      ok(cards > 0 && !errors.length, `${JSON.stringify(views)}: tavlan ritas (${cards} kort, fel: ${errors.join("; ") || "inga"})`);
      await open.closeAll();
    }
  }
}
