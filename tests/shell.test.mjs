// Skalet runt tavlan: URL:en, sparade vyer, Sync now, uppstarten och mobilmenyn. Fynd från
// granskningen av skalet, var och en med ett test som fäller den gamla koden.
import { group, eq, ok } from "./assert.mjs";
import { githubStub } from "./fixture.mjs";

// board.config.json som GitHub har den: en fil med en sha som räknas upp, och 409 för en
// skrivning mot en sha som inte längre gäller — det andra fönstrets verklighet.
function konfig(init) {
  let fil = JSON.stringify(init, null, 2) + "\n", sha = 1;
  const svar = [];
  return {
    get fil() { return JSON.parse(fil); },
    svar,
    async handler(route) {
      const req = route.request();
      if (new URL(req.url()).pathname.endsWith("/contents/board.config.json")) {
        if (req.method() === "PUT") {
          const b = JSON.parse(req.postData());
          await new Promise((r) => setTimeout(r, 200));
          if (b.sha !== "s" + sha) { svar.push(409); return route.fulfill({ status: 409, contentType: "application/json", body: "{}" }); }
          fil = Buffer.from(b.content, "base64").toString(); sha++; svar.push(201);
          return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ content: { sha: "s" + sha } }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json",
          body: JSON.stringify({ sha: "s" + sha, content: Buffer.from(fil).toString("base64") }) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ login: "t", permissions: { push: true } }) });
    },
  };
}
async function sparaVy(p, namn) {
  await p.getByRole("button", { name: /^Save view$/ }).first().click();
  await p.waitForSelector(".inputpop .fp-search");
  await p.fill(".inputpop .fp-search", namn);
  await p.keyboard.press("Enter");
}
const toast = (p) => p.evaluate(() => (document.querySelector(".toast") || {}).textContent || "");

export async function run({ open }) {
  group("en sparad vy skrivs in i filens lista, inte över den");
  {
    // Vylistan skrevs från tavlans kopia, upp till en timme gammal, och ersatte filens:
    // en vy sparad i en annan flik eller för en minut sedan raderades av nästa sparning,
    // med "✓ Saved" båda gångerna. Filen har här en vy tavlan inte känner till, och en
    // namnlös post någon håller på med för hand.
    const k = konfig({ title: "T", repoUrl: "https://github.com/acme/alpha",
      views: [{ q: "status:now", note: "namnges sen" }, { name: "Annan", q: "priority:low" }] });
    const p = await open("?q=priority%3Ahigh", { token: true, github: k.handler });
    await sparaVy(p, "Min");
    await p.waitForFunction(() => /✓|✗/.test((document.querySelector(".toast") || {}).textContent || ""), null, { timeout: 8000 });
    eq(k.fil.views.map((v) => v.name || "(namnlös)"), ["(namnlös)", "Annan", "Min"], "den nya läggs till, det andra i filen står kvar");
    eq(k.fil.title, "T", "och filens övriga nycklar med");
    await open.closeAll();
  }

  group("två snabba Update skriver en gång var, och säger att det gick");
  {
    // Två PUT på samma sha: den andra fick 409 och sa "✗ … nothing was written" efter att
    // den första hade landat — och kallade konfigurationsfilen en puck.
    const cfg = { title: "T", repoUrl: "https://github.com/acme/alpha", views: [{ name: "High", q: "priority:high" }] };
    const k = konfig(cfg);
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
    while (k.svar.length < 2) await p.waitForTimeout(100);
    await p.waitForTimeout(300);
    eq(k.svar, [201, 201], "båda skrivningarna går igenom, den andra efter den första");
    ok(/✓/.test(await toast(p)), `och det sista som sägs är att det sparades: ${await toast(p)}`);
    eq(k.fil.views.map((v) => [v.name, v.group]), [["High", "repo"]], "vyn uppdateras på sin plats");
    await open.closeAll();
  }

  group("Sync now laddar inte om över en brödtext man skriver");
  {
    // `finishSync` laddade om sidan så fort körningen var klar. Väntan tillbringas ofta inne
    // i en puck, och en påbörjad brödtext försvann utan ett ord.
    let id = 41, klar = false;
    const handler = (route) => {
      const url = new URL(route.request().url());
      const json = (b, st = 200) => route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(b) });
      if (url.pathname.endsWith("/dispatches")) { id++; return route.fulfill({ status: 204, body: "" }); }
      if (url.pathname.endsWith("/runs")) return json({ workflow_runs: [{ id, status: klar ? "completed" : "in_progress", conclusion: klar ? "success" : null }] });
      return json({ login: "t", permissions: { push: true } });
    };
    const p = await open("#alpha/a-now", { token: true, github: handler, data: (d) => { d.config = { ...d.config, syncWorkflow: "sync.yml" }; return d; } });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.evaluate(() => { window.__kvar = true; });
    await p.locator("#syncNow").click();
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    await p.locator(".body-editor").fill("Halvskriven text som inte får försvinna");
    klar = true;
    await p.waitForTimeout(6000); // en poll (4 s) och lite till
    const läge = await p.evaluate(() => ({ kvar: window.__kvar === true, text: (document.querySelector(".body-editor") || {}).value || null }));
    eq(läge, { kvar: true, text: "Halvskriven text som inte får försvinna" }, "sidan står kvar och texten med");
    // …och när redigeringen är över laddar den om, som den skulle.
    await p.locator(".body-edit-actions button", { hasText: /Cancel/ }).click();
    await p.waitForFunction(() => window.__kvar === undefined, null, { timeout: 5000 }).catch(() => {});
    ok(await p.evaluate(() => window.__kvar === undefined), "när redigeringen stängs laddar sidan om");
    await open.closeAll();
  }

  group("en vik följer inte med till en annan gruppering");
  {
    // `collapsed` lästes ur länken eller minnet oavsett vilken gruppering nycklarna hörde
    // till: en vikt "Unrouted" under agent låg kvar i URL:en under priority, där inget hink
    // heter så, och tände Display-pricken på en tavla som inte visade något annorlunda.
    const p = await open("?layout=list&group=agent");
    await p.locator(".list-group").filter({ hasText: "Unrouted" }).first().locator("button").first().click();
    await p.waitForTimeout(200);
    ok(/collapsed=/.test(await p.evaluate(() => location.search)), "vikningen skrivs i URL:en");
    // En länk till samma vy med en annan gruppering: vikningen kommer ur vyns minne.
    await p.goto(p.url().replace(/\?.*$/, "?layout=list&group=priority"));
    await p.waitForTimeout(300);
    const läge = await p.evaluate(() => ({ url: location.search, shut: document.querySelectorAll(".list-group.shut").length }));
    ok(!/collapsed=/.test(läge.url) && läge.shut === 0, `ingen vik under priority: ${JSON.stringify(läge)}`);
    await open.closeAll();
  }

  group("nycklar som inte namnger någon grupp släpps, och pricken säger default");
  {
    for (const q of ["?layout=list&collapsed=bogus", "?view=inbox&group=repo", "?view=ready&done=1", "?layout=list&empty=0"]) {
      const p = await open(q);
      await p.waitForTimeout(200);
      const läge = await p.evaluate(() => ({ url: location.search, dot: !document.getElementById("displayDot").hidden }));
      eq(läge.dot, false, `${q}: Display-pricken är släckt (${JSON.stringify(läge)})`);
      if (/bogus/.test(q)) ok(!/collapsed/.test(läge.url), `${q}: den okända nyckeln står inte kvar i URL:en`);
      await open.closeAll();
    }
  }

  group("Tillbaka efter sidomenyn ritar tavlan om");
  {
    // popstate läste bara hashen: Tillbaka från Ready (via en öppen puck) gav "All pucks"-
    // URL:en men Ready-tavlan, tills man laddade om.
    const p = await open("");
    await p.locator('.card[data-id="alpha/a-now"]').first().click();
    await p.waitForTimeout(300);
    await p.locator(".focusbtn.focus-ready").click();
    await p.waitForTimeout(300);
    await p.goBack();
    await p.waitForTimeout(400);
    const läge = await p.evaluate(() => ({ url: location.search, title: document.getElementById("viewTitleBtn").textContent.replace(/\s+/g, " ").trim() }));
    ok(läge.url === "" && /^All pucks/.test(läge.title), `URL och tavla är överens: ${JSON.stringify(läge)}`);
    await open.closeAll();
  }

  group("en sparad vy som laddas om är fortfarande den vyn");
  {
    // `state.fromView` sattes bara av ett klick i sidomenyn. En omladdning eller en delad
    // länk till vyn tappade det, och en vikning skrevs då in i den inbyggda Ready-vyns minne.
    const cfg = { title: "T", views: [{ name: "ReadyByRepo", view: "ready", layout: "list", group: "repo" }] };
    const p = await open("?view=ready&layout=list&group=repo", { data: (d) => { d.config = { ...d.config, ...structuredClone(cfg) }; return d; } });
    await p.waitForTimeout(200);
    await p.locator(".list-group").first().locator("button").first().click();
    await p.waitForTimeout(200);
    const läge = await p.evaluate(() => ({
      title: document.getElementById("viewTitleBtn").textContent.replace(/\s+/g, " ").trim(),
      ready: (JSON.parse(localStorage.getItem("roadmap-display") || "{}") || {}).ready || null,
    }));
    ok(/ReadyByRepo/.test(läge.title) && /edited/i.test(läge.title), `rubriken säger att vyn är ändrad: ${läge.title}`);
    eq(läge.ready, null, "Ready-vyns eget minne rörs inte");
    await open.closeAll();
  }

  group("mobilmenyn: stängd är den utom räckhåll, öppen går den att stänga");
  {
    const p = await open("", { token: true, viewport: { width: 390, height: 844 }, hasTouch: true });
    await p.waitForTimeout(300);
    const stängd = await p.evaluate(() => ({ inert: document.getElementById("sidebar").inert, exp: document.getElementById("menuToggle").getAttribute("aria-expanded") }));
    eq(stängd, { inert: true, exp: "false" }, "stängd: inert, och knappen säger det");
    await p.locator("#menuToggle").click();
    await p.waitForTimeout(300);
    const öppen = await p.evaluate(() => ({ inert: document.getElementById("sidebar").inert, exp: document.getElementById("menuToggle").getAttribute("aria-expanded") }));
    eq(öppen, { inert: false, exp: "true" }, "öppen: nåbar, och knappen säger det");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
    const efter = await p.evaluate(() => ({ open: document.querySelector(".app").classList.contains("menu-open"), focus: document.activeElement && document.activeElement.id }));
    eq(efter, { open: false, focus: "menuToggle" }, "Escape stänger menyn och lämnar fokus på knappen");
    await p.locator("#menuToggle").click();
    await p.waitForTimeout(300);
    await p.locator("#sideNew").click();
    await p.waitForTimeout(300);
    eq(await p.evaluate(() => document.querySelector(".app").classList.contains("menu-open")), false, "New stänger menyn bakom sig");
    await open.closeAll();
  }

  group("en sparad vy som viker en grupp utan puckar just nu är fortfarande sig själv");
  {
    // Vikningar som inte namngav någon grupp släpptes när länken lästes — också under agent,
    // där en grupp utan puckar i dag bara är tom för stunden. Vyn som viker den läste då
    // "(edited)" i samma ögonblick som den öppnades, och Update erbjöd sig att skriva över den.
    const cfg = { views: [{ name: "Spöke", layout: "list", group: "agent", collapsed: "design" }] };
    const p = await open("", { data: (d) => { d.config = { ...d.config, ...structuredClone(cfg) }; return d; } });
    await p.locator("#savedViews .focusbtn").first().click();
    await p.waitForTimeout(300);
    const titel = await p.evaluate(() => document.getElementById("viewTitleBtn").textContent.replace(/\s+/g, " ").trim());
    ok(/Spöke/.test(titel) && !/edited/i.test(titel), `vyn är oförändrad: ${titel}`);
    await open.closeAll();
  }

  group("ett filter satt inne i en puck står kvar när pucken stängs");
  {
    // Pucken stängs med history.back(), och posten den landar på kan ha en äldre sökning
    // än tavlan. Tillbaka läser nu om URL:en, så den egna stängningen får inte göra det.
    // (I dag lämnar ⌘K pucken redan när filtret sätts, så testet fäller inte den gamla
    // koden — det håller vägen som finns, se `ownBack` i app.js.)
    const p = await open("");
    await p.locator('.card[data-id="alpha/a-now"]').first().click();
    await p.waitForTimeout(300);
    await p.keyboard.press("Control+k");
    await p.waitForTimeout(200);
    await p.keyboard.type("ui"); // raden "#ui Filter"
    await p.waitForTimeout(300);
    await p.keyboard.press("Enter");
    await p.waitForTimeout(300);
    ok(/q=[^&]*ui/.test(await p.evaluate(() => location.search)), "filtret står i URL:en medan pucken är öppen");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(500);
    const läge = await p.evaluate(() => ({ url: location.search, puck: document.body.classList.contains("viewing-puck") }));
    ok(!läge.puck && /q=[^&]*ui/.test(läge.url), `pucken stängd, filtret kvar: ${JSON.stringify(läge)}`);
    await open.closeAll();
  }

  group("Sync now laddar inte om till en skörd som är äldre än en ändring man gjort under tiden");
  {
    // Omladdningen väntade tills redigeringen var klar och laddade sedan skörden från före
    // den: pucken visade den gamla texten under "✓ Synced". En ny puck räknades inte ens
    // som en skrivning, så omladdningen kunde också skära av den mitt i.
    let id = 41, klar = false;
    const gh = githubStub();
    const handler = (route) => {
      const url = new URL(route.request().url());
      const json = (b, st = 200) => route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(b) });
      if (url.pathname.endsWith("/dispatches")) { id++; return route.fulfill({ status: 204, body: "" }); }
      if (url.pathname.endsWith("/runs")) return json({ workflow_runs: [{ id, status: klar ? "completed" : "in_progress", conclusion: klar ? "success" : null }] });
      return gh.handler(route);
    };
    const p = await open("#alpha/a-parent", { token: true, github: handler, data: (d) => { d.config = { ...d.config, syncWorkflow: "sync.yml" }; return d; } });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.evaluate(() => { window.__kvar = true; });
    await p.locator("#syncNow").click();
    await p.locator(".prop-trigger", { hasText: "Add puck" }).click();
    await p.waitForTimeout(250);
    await p.locator(".pick-find input").fill("Mitt i synken");
    await p.waitForTimeout(250);
    await p.locator(".pick-create").click();
    await p.waitForTimeout(600);
    eq(gh.writes.length, 1, "den nya pucken skrivs");
    klar = true;
    await p.waitForTimeout(6000);
    eq(await p.evaluate(() => window.__kvar === true), true, "sidan laddas inte om");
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
    const läge = await p.evaluate(() => ({ meny: document.querySelector(".app").classList.contains("menu-open"), puck: document.body.classList.contains("viewing-puck") }));
    eq(läge, { meny: false, puck: true }, "menyn stängs, pucken står kvar");
    await open.closeAll();
  }

  group("en board.config.json vars views inte är en lista släcker inte tavlan");
  {
    // Filen redigeras för hand. `"views": {}` kastade på `.filter` och ritade ingenting.
    for (const views of [{}, "oops"]) {
      const fel = [];
      const p = await open("", { data: (d) => { d.config.views = views; return d; } });
      p.on("pageerror", (e) => fel.push(e.message));
      await p.reload();
      await p.waitForTimeout(400);
      const kort = await p.evaluate(() => document.querySelectorAll("#board [data-id]").length);
      ok(kort > 0 && !fel.length, `${JSON.stringify(views)}: tavlan ritas (${kort} kort, fel: ${fel.join("; ") || "inga"})`);
      await open.closeAll();
    }
  }
}
