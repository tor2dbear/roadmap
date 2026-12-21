// The puck page: the deep link, the pane, the tabs. Findings from the detail-pane review,
// each with a check that fails on the old code.
import { githubStub } from "./fixture.mjs";
import { group, eq, ok } from "./assert.mjs";

const pageState = (p) => p.evaluate(() => ({ hash: location.hash, puck: document.body.classList.contains("viewing-puck") }));
const pickTab = (p, name) => p.evaluate((n) => [...document.querySelectorAll("#detailContent .tab-btn")].find((b) => b.textContent === n).click(), name);
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export async function run({ open }) {
  group("Escape i brödtextredigeraren stänger inte pucken");
  {
    // The pane's Escape closed the whole puck mid-edit, and the text went with it.
    const p = await open("#alpha/a-now", { token: true, github: githubStub().handler });
    await p.waitForTimeout(300);
    await p.locator("#detailContent .body-edit").click();
    await p.locator(".body-editor").fill("Viktig ny text");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
    eq((await pageState(p)).puck, true, "pucken står kvar");
    eq(await p.locator(".body-editor").inputValue(), "Viktig ny text", "och texten i redigeraren");
    await open.closeAll();
  }

  group("en puck som lämnas med redigeraren öppen behåller texten");
  {
    // Back, the breadcrumb and the sidebar never ran Save or Cancel: the text went with the
    // pane. It is kept now as a failed save is kept, in the tab.
    const p = await open("", { token: true, github: githubStub().handler });
    await p.locator('.card[data-id="alpha/a-now"]').click();
    await p.waitForTimeout(300);
    await p.locator("#detailContent .body-edit").click();
    await p.locator(".body-editor").fill("Halvfärdig tanke");
    await p.goBack();
    await p.waitForTimeout(300);
    eq((await pageState(p)).puck, false, "Tillbaka lämnar pucken");
    await p.locator('.card[data-id="alpha/a-now"]').click();
    await p.waitForTimeout(300);
    await p.locator("#detailContent .body-edit").click();
    eq(await p.locator(".body-editor").inputValue(), "Halvfärdig tanke", "texten är tillbaka när redigeraren öppnas igen");
    await open.closeAll();
  }

  group("återställd text som lämnas igen behåller sin varning");
  {
    // The text was kept again with the board's body as its base. The next time "the puck's
    // text changed since you wrote it" was missing, and Save replaced text nobody had seen.
    const p = await open("#alpha/a-now", { token: true, github: githubStub().handler });
    await p.waitForTimeout(300);
    await p.evaluate(() => sessionStorage.setItem("roadmap-unsaved-body:alpha/a-now", JSON.stringify({ text: "Min text", base: "En äldre brödtext" })));
    const editorNote = async () => {
      await p.locator('.card[data-id="alpha/a-now"]').click().catch(() => {});
      await p.waitForTimeout(300);
      await p.locator("#detailContent .body-edit").click();
      return p.evaluate(() => (document.querySelector(".body-edit-note") || {}).textContent || "");
    };
    ok(/changed since you wrote it/.test(await editorNote()), "varningen visas första gången");
    await p.goBack();
    await p.waitForTimeout(300);
    ok(/changed since you wrote it/.test(await editorNote()), "och igen efter att pucken lämnats");
    await open.closeAll();
  }

  group("ett utkast som skrivs tillbaka till originalet glöms");
  {
    // Codex (#86): leave, open the draft, write the puck's text back, leave again — the old
    // draft came back the next time.
    const p = await open("#alpha/a-now", { token: true, github: githubStub().handler });
    await p.waitForTimeout(300);
    const startEdit = async () => {
      await p.locator('.card[data-id="alpha/a-now"]').click().catch(() => {});
      await p.waitForTimeout(300);
      await p.locator("#detailContent .body-edit").click();
    };
    await startEdit();
    await p.locator(".body-editor").fill("Ett utkast");
    await p.goBack(); await p.waitForTimeout(300);
    await startEdit();
    eq(await p.locator(".body-editor").inputValue(), "Ett utkast", "utkastet kommer tillbaka");
    await p.locator(".body-editor").fill("Body of a-now");
    await p.goBack(); await p.waitForTimeout(300);
    await startEdit();
    eq(await p.locator(".body-editor").inputValue(), "Body of a-now", "men inte efter att det skrivits tillbaka");
    await open.closeAll();
  }

  group("en uppdatering av pucken behåller fliken och platsen");
  {
    // The permissions probe at boot, and every edit, redrew the puck from the start:
    // Activity became Overview and a reader 900px down landed at the top.
    const stub = githubStub({ delay: (req) => /\/commits/.test(req.url()) ? 0 : 1500 });
    const commits = [{ commit: { message: "roadmap: a-now → now", author: { name: "x", date: "2026-12-01T00:00:00Z" } }, html_url: "https://github.com/x", author: null }];
    const gh = (route) => /\/commits\?/.test(route.request().url()) ? json(route, commits) : stub.handler(route);
    const longBody = (d) => { d.items.find((i) => i.id === "alpha/a-now").body = Array.from({ length: 120 }, (_, i) => "Rad " + i).join("\n\n"); return d; };
    const openPage = () => open("#alpha/a-now", { token: true, github: gh, data: longBody, viewport: { width: 1200, height: 600 } });
    let p = await openPage();
    await p.waitForTimeout(100);
    await p.evaluate(() => { document.getElementById("work").scrollTop = 300; });
    const before = await p.evaluate(() => document.getElementById("work").scrollTop);
    await p.waitForTimeout(2500); // the permissions probe answers, the puck is redrawn
    ok(before > 0, `sidan går att skrolla (${before})`);
    eq(await p.evaluate(() => document.getElementById("work").scrollTop), before, "läsaren står kvar där den var");
    await open.closeAll();
    p = await openPage();
    await p.waitForTimeout(100);
    await pickTab(p, "Activity");
    await p.waitForTimeout(2500);
    const after = await p.evaluate(() => ({
      tab: document.querySelector("#detailContent .tab-btn.on").textContent,
      rows: document.querySelectorAll("#detailContent .activity-item").length,
    }));
    eq(after, { tab: "Activity", rows: 1 }, "och fliken man valt är kvar");
    await open.closeAll();
  }

  group("brödsmulans väg till tavlan går till tavlan");
  {
    // "Back to the board" was history.back(): from board → B → A (via B's parent) it landed
    // on B.
    const p = await open("");
    await p.locator('.card[data-id="beta/b-member"]').click();
    await p.waitForTimeout(200);
    await p.evaluate(() => document.querySelector(".detail-crumb .crumb-back").click());
    await p.waitForTimeout(300);
    ok((await pageState(p)).hash !== "#beta/b-member", "etappen är öppen");
    await p.evaluate(() => document.querySelector(".detail-crumb .crumb-home").click());
    await p.waitForTimeout(400);
    eq(await pageState(p), { hash: "", puck: false }, "tavlan, inte den förra pucken");
    // And Back from there is the board's own previous entry, not the pucks.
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
    await pickTab(p, "Discussion");
    await p.waitForTimeout(500);
    const text = await p.evaluate(() => document.querySelector("#detailContent .tab-panel:not([hidden])").textContent);
    ok(!/No comments yet/.test(text) && /Couldn’t load the comments/.test(text), `säger att de inte gick att läsa: ${text.slice(0, 120)}`);
    await open.closeAll();
  }

  group("en flik som inte gick att ladda försöks igen");
  {
    // The tab was marked loaded before the fetch: rate-limited once, rate-limited for good.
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
    await pickTab(p, "Activity");
    await p.waitForTimeout(300);
    await pickTab(p, "Overview");
    await pickTab(p, "Activity");
    await p.waitForTimeout(300);
    eq(await p.evaluate(() => document.querySelectorAll("#detailContent .activity-item").length), 1, "andra försöket visar historiken");
    await open.closeAll();
  }

  group("en loop som lagas på tavlan slutar flaggas som loop");
  {
    // `relink` dropped only parent-missing. A puck with parent-cycle given a real parent in
    // Part of got the right commit and the right link — and the warning "closes a loop —
    // the link is ignored" under the link, until the next harvest.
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
    const cases = {
      titel: (a) => { a.title = "Honour ROADMAP_PREVIOUS_URL_FALLBACK_TO_COMMITTED_SNAPSHOT in sync"; },
      beroende: (a) => { a.depends = ["tor2dbear/some_long_repository_name#a_puck_slug_that_was_renamed"]; a.missingDepends = a.depends; a.blockedBy = a.depends; a.signals = [{ type: "depends-missing" }]; },
      etapp: (a) => { a.parent = "tor2dbear/some_long_repository_name#a_parent_slug_that_was_renamed"; a.signals = [{ type: "parent-missing" }]; },
    };
    for (const [name, f] of Object.entries(cases)) {
      const p = await open("#alpha/a-parent", { viewport: { width: 390, height: 844 }, data: (d) => { f(d.items.find((i) => i.id === "alpha/a-parent")); return d; } });
      await p.waitForTimeout(300);
      const w = await p.evaluate(() => { const w = document.querySelector(".work"); return [w.scrollWidth, w.clientWidth]; });
      ok(w[0] <= w[1], `${name}: sidan är inte bredare än fönstret (${w[0]} mot ${w[1]})`);
      await open.closeAll();
    }
  }
}
