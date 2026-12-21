// Puckens sida: djuplänken, panelen, flikarna. Fynd från granskningen av detaljpanelen,
// var och en med ett test som fäller den gamla koden.
import { githubStub } from "./fixture.mjs";
import { group, eq, ok } from "./assert.mjs";

const läge = (p) => p.evaluate(() => ({ hash: location.hash, puck: document.body.classList.contains("viewing-puck") }));
const flik = (p, namn) => p.evaluate((n) => [...document.querySelectorAll("#detailContent .tab-btn")].find((b) => b.textContent === n).click(), namn);
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export async function run({ open }) {
  group("Escape i brödtextredigeraren stänger inte pucken");
  {
    // Panelens Escape stängde hela pucken mitt i en redigering, och texten följde med.
    const p = await open("#alpha/a-now", { token: true, github: githubStub().handler });
    await p.waitForTimeout(300);
    await p.locator("#detailContent .body-edit").click();
    await p.locator(".body-editor").fill("Viktig ny text");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
    eq((await läge(p)).puck, true, "pucken står kvar");
    eq(await p.locator(".body-editor").inputValue(), "Viktig ny text", "och texten i redigeraren");
    await open.closeAll();
  }

  group("en puck som lämnas med redigeraren öppen behåller texten");
  {
    // Tillbaka, brödsmulan och sidomenyn körde aldrig Save eller Cancel: texten försvann
    // med panelen. Den sparas nu som en misslyckad sparning sparas, i fliken.
    const p = await open("", { token: true, github: githubStub().handler });
    await p.locator('.card[data-id="alpha/a-now"]').click();
    await p.waitForTimeout(300);
    await p.locator("#detailContent .body-edit").click();
    await p.locator(".body-editor").fill("Halvfärdig tanke");
    await p.goBack();
    await p.waitForTimeout(300);
    eq((await läge(p)).puck, false, "Tillbaka lämnar pucken");
    await p.locator('.card[data-id="alpha/a-now"]').click();
    await p.waitForTimeout(300);
    await p.locator("#detailContent .body-edit").click();
    eq(await p.locator(".body-editor").inputValue(), "Halvfärdig tanke", "texten är tillbaka när redigeraren öppnas igen");
    await open.closeAll();
  }

  group("återställd text som lämnas igen behåller sin varning");
  {
    // Texten sparades om med tavlans brödtext som bas. Nästa gång saknades "the puck's
    // text changed since you wrote it", och Save skrev över en text ingen hade sett.
    const p = await open("#alpha/a-now", { token: true, github: githubStub().handler });
    await p.waitForTimeout(300);
    await p.evaluate(() => sessionStorage.setItem("roadmap-unsaved-body:alpha/a-now", JSON.stringify({ text: "Min text", base: "En äldre brödtext" })));
    const not = async () => {
      await p.locator('.card[data-id="alpha/a-now"]').click().catch(() => {});
      await p.waitForTimeout(300);
      await p.locator("#detailContent .body-edit").click();
      return p.evaluate(() => (document.querySelector(".body-edit-note") || {}).textContent || "");
    };
    ok(/changed since you wrote it/.test(await not()), "varningen visas första gången");
    await p.goBack();
    await p.waitForTimeout(300);
    ok(/changed since you wrote it/.test(await not()), "och igen efter att pucken lämnats");
    await open.closeAll();
  }

  group("ett utkast som skrivs tillbaka till originalet glöms");
  {
    // Codex (#86): lämna, öppna utkastet, skriv tillbaka puckens text, lämna igen — det
    // gamla utkastet kom tillbaka nästa gång.
    const p = await open("#alpha/a-now", { token: true, github: githubStub().handler });
    await p.waitForTimeout(300);
    const redigera = async () => {
      await p.locator('.card[data-id="alpha/a-now"]').click().catch(() => {});
      await p.waitForTimeout(300);
      await p.locator("#detailContent .body-edit").click();
    };
    await redigera();
    await p.locator(".body-editor").fill("Ett utkast");
    await p.goBack(); await p.waitForTimeout(300);
    await redigera();
    eq(await p.locator(".body-editor").inputValue(), "Ett utkast", "utkastet kommer tillbaka");
    await p.locator(".body-editor").fill("Body of a-now");
    await p.goBack(); await p.waitForTimeout(300);
    await redigera();
    eq(await p.locator(".body-editor").inputValue(), "Body of a-now", "men inte efter att det skrivits tillbaka");
    await open.closeAll();
  }

  group("en uppdatering av pucken behåller fliken och platsen");
  {
    // Behörighetsfrågan vid start, och varje redigering, ritade om pucken från början:
    // Activity blev Overview och en läsare 900 px ned hamnade högst upp.
    const stub = githubStub({ delay: (req) => /\/commits/.test(req.url()) ? 0 : 1500 });
    const commits = [{ commit: { message: "roadmap: a-now → now", author: { name: "x", date: "2026-12-01T00:00:00Z" } }, html_url: "https://github.com/x", author: null }];
    const gh = (route) => /\/commits\?/.test(route.request().url()) ? json(route, commits) : stub.handler(route);
    const lång = (d) => { d.items.find((i) => i.id === "alpha/a-now").body = Array.from({ length: 120 }, (_, i) => "Rad " + i).join("\n\n"); return d; };
    const sida = () => open("#alpha/a-now", { token: true, github: gh, data: lång, viewport: { width: 1200, height: 600 } });
    let p = await sida();
    await p.waitForTimeout(100);
    await p.evaluate(() => { document.getElementById("work").scrollTop = 300; });
    const före = await p.evaluate(() => document.getElementById("work").scrollTop);
    await p.waitForTimeout(2500); // behörighetsfrågan svarar, pucken ritas om
    ok(före > 0, `sidan går att skrolla (${före})`);
    eq(await p.evaluate(() => document.getElementById("work").scrollTop), före, "läsaren står kvar där den var");
    await open.closeAll();
    p = await sida();
    await p.waitForTimeout(100);
    await flik(p, "Activity");
    await p.waitForTimeout(2500);
    const efter = await p.evaluate(() => ({
      flik: document.querySelector("#detailContent .tab-btn.on").textContent,
      rader: document.querySelectorAll("#detailContent .activity-item").length,
    }));
    eq(efter, { flik: "Activity", rader: 1 }, "och fliken man valt är kvar");
    await open.closeAll();
  }

  group("brödsmulans väg till tavlan går till tavlan");
  {
    // "Back to the board" var history.back(): från tavla → B → A (via B:s etapp) landade
    // den på B.
    const p = await open("");
    await p.locator('.card[data-id="beta/b-member"]').click();
    await p.waitForTimeout(200);
    await p.evaluate(() => document.querySelector(".detail-crumb .crumb-back").click());
    await p.waitForTimeout(300);
    ok((await läge(p)).hash !== "#beta/b-member", "etappen är öppen");
    await p.evaluate(() => document.querySelector(".detail-crumb .crumb-home").click());
    await p.waitForTimeout(400);
    eq(await läge(p), { hash: "", puck: false }, "tavlan, inte den förra pucken");
    // Och Tillbaka därifrån är tavlans egen förra post, inte puckarna.
    await open.closeAll();
  }

  group("kommentarer som inte gick att läsa är inte en tom tråd");
  {
    const gh = (route) => {
      const u = route.request().url();
      if (/\/comments/.test(u)) return route.fulfill({ status: 403, body: "{}" });
      if (/\/issues\/7$/.test(u)) return json(route, { number: 7, title: "T", state: "open", body: "", user: { login: "u" } });
      return route.fulfill({ status: 404, body: "{}" });
    };
    const p = await open("#alpha/a-now", { github: gh, data: (d) => { d.items.find((i) => i.id === "alpha/a-now").issue = 7; return d; } });
    await p.waitForTimeout(300);
    await flik(p, "Discussion");
    await p.waitForTimeout(500);
    const text = await p.evaluate(() => document.querySelector("#detailContent .tab-panel:not([hidden])").textContent);
    ok(!/No comments yet/.test(text) && /Couldn’t load the comments/.test(text), `säger att de inte gick att läsa: ${text.slice(0, 120)}`);
    await open.closeAll();
  }

  group("en flik som inte gick att ladda försöks igen");
  {
    // Fliken markerades som laddad innan hämtningen: en gång rate-limitad, alltid det.
    let försök = 0;
    const gh = (route) => {
      if (/\/commits\?/.test(route.request().url())) {
        försök++;
        return försök === 1 ? route.fulfill({ status: 403, body: "{}" })
          : json(route, [{ commit: { message: "andra gången", author: { name: "x", date: "2026-12-01T00:00:00Z" } }, html_url: "https://github.com/x" }]);
      }
      return route.fulfill({ status: 404, body: "{}" });
    };
    const p = await open("#alpha/a-now", { github: gh });
    await p.waitForTimeout(300);
    await flik(p, "Activity");
    await p.waitForTimeout(300);
    await flik(p, "Overview");
    await flik(p, "Activity");
    await p.waitForTimeout(300);
    eq(await p.evaluate(() => document.querySelectorAll("#detailContent .activity-item").length), 1, "andra försöket visar historiken");
    await open.closeAll();
  }

  group("en loop som lagas på tavlan slutar flaggas som loop");
  {
    // `relink` släppte bara parent-missing. En puck med parent-cycle som fick en riktig
    // etapp vald i Part of fick rätt commit och rätt länk — och varningen "closes a loop —
    // the link is ignored" under länken, tills nästa skörd.
    const gh = githubStub();
    const p = await open("#alpha/a-now", { token: true, github: gh.handler, data: (d) => {
      const a = d.items.find((i) => i.id === "alpha/a-now"); a.parent = "a-now"; a.signals = [{ type: "parent-cycle" }]; return d; } });
    await p.waitForTimeout(400);
    await p.locator('.prop[data-field="parent"] .prop-trigger').first().click();
    await p.waitForTimeout(200);
    await p.locator(".pick-find input").fill("A parent");
    await p.waitForTimeout(200);
    await p.locator(".pick-list .row", { hasText: "A parent" }).first().click();
    await p.waitForTimeout(1200);
    ok(gh.writes.some((w) => /parent: a-parent/.test(w.content)), "länken skrivs");
    eq(await p.evaluate(() => window.__ROADMAP__.items.find((i) => i.id === "alpha/a-now").signals.map((g) => g.type)), [], "och flaggan går");
    await open.closeAll();
  }

  group("en obruten textrad skjuter inte puckens sida åt sidan på en telefon");
  {
    const fall = {
      titel: (a) => { a.title = "Honour ROADMAP_PREVIOUS_URL_FALLBACK_TO_COMMITTED_SNAPSHOT in sync"; },
      beroende: (a) => { a.depends = ["tor2dbear/some_long_repository_name#a_puck_slug_that_was_renamed"]; a.missingDepends = a.depends; a.blockedBy = a.depends; a.signals = [{ type: "depends-missing" }]; },
      etapp: (a) => { a.parent = "tor2dbear/some_long_repository_name#a_parent_slug_that_was_renamed"; a.signals = [{ type: "parent-missing" }]; },
    };
    for (const [namn, f] of Object.entries(fall)) {
      const p = await open("#alpha/a-parent", { viewport: { width: 390, height: 844 }, data: (d) => { f(d.items.find((i) => i.id === "alpha/a-parent")); return d; } });
      await p.waitForTimeout(300);
      const w = await p.evaluate(() => { const w = document.querySelector(".work"); return [w.scrollWidth, w.clientWidth]; });
      ok(w[0] <= w[1], `${namn}: sidan är inte bredare än fönstret (${w[0]} mot ${w[1]})`);
      await open.closeAll();
    }
  }
}
