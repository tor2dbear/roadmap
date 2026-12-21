// The Display panel as an interface: its place, its focus, its rows. Findings from the
// review of the view's shape, each with a check that fails on the old code.
import { group, eq, ok } from "./assert.mjs";

async function properties(p) {
  await p.locator("#displayBtn").click();
  await p.waitForSelector(".display-pop, .sheet");
  await p.locator(".dp-row").filter({ hasText: "Properties" }).click();
  await p.waitForTimeout(200);
}

export async function run({ open }) {
  group("en kapad Display-meny behåller sin plats när man bockar");
  {
    // The level was rebuilt on every tick, the uncapped measure clamped the shell to 0, and
    // the checkbox just ticked fell below the popover's edge.
    const p = await open("?props=repo", { viewport: { width: 1400, height: 420 } });
    await properties(p);
    await p.evaluate(() => { const s = document.querySelector(".display-pop"); s.scrollTop = s.scrollHeight; });
    await p.waitForTimeout(150);
    const before = await p.evaluate(() => document.querySelector(".display-pop").scrollTop);
    ok(before > 0, `menyn är kapad och skrollad (${before})`);
    await p.locator('.display-pop input[data-field="tags"]').click();
    await p.waitForTimeout(250);
    const after = await p.evaluate(() => {
      const s = document.querySelector(".display-pop"), r = s.getBoundingClientRect();
      const c = s.querySelector('input[data-field="tags"]').getBoundingClientRect();
      return { top: s.scrollTop, inside: c.top >= r.top && c.bottom <= r.bottom };
    });
    ok(after.top > 0 && after.inside, `platsen står kvar och rutan syns: ${JSON.stringify(after)}`);
    await open.closeAll();
  }

  group("fokus stannar i Display-menyn genom nivåerna");
  {
    // Every level change and every action rebuilt the body and left focus on <body>.
    const p = await open("");
    await p.locator("#displayBtn").click();
    await p.waitForSelector(".display-pop");
    await p.locator(".dp-row").filter({ hasText: "Properties" }).focus();
    await p.keyboard.press("Enter");
    await p.waitForTimeout(250);
    const inLevel = await p.evaluate(() => !!document.activeElement && !!document.activeElement.closest(".display-pop"));
    ok(inLevel, "in i en nivå: fokus står i menyn");
    await p.locator('.display-pop input[data-field="repo"]').focus();
    await p.keyboard.press("Space");
    await p.waitForTimeout(250);
    eq(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-field")), "repo", "en bock: samma ruta har fokus kvar");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(250);
    const back = await p.evaluate(() => document.activeElement && document.activeElement.textContent.trim().slice(0, 10));
    ok(/^Properties/.test(back || ""), `tillbaka: fokus på raden man kom från (${back})`);
    await open.closeAll();
  }

  group("den första bocken flyttar inte raderna under fingret");
  {
    const p = await open("", { viewport: { width: 390, height: 844 }, hasTouch: true });
    await properties(p);
    const y = () => p.evaluate(() => Math.round(document.querySelector('input[data-field="tags"]').getBoundingClientRect().top));
    const before = await y();
    await p.locator('input[data-field="repo"]').click();
    await p.waitForTimeout(250);
    eq(await y(), before, "Labels står där den stod");
    await open.closeAll();
  }

  group("Reset to default visas bara när något är ändrat");
  {
    const p = await open("");
    await p.locator("#displayBtn").click();
    await p.waitForSelector(".display-pop");
    eq(await p.locator(".dp-reset").isVisible(), false, "på standardtavlan: ingen Reset");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(150);
    const q = await open("?group=repo");
    await q.locator("#displayBtn").click();
    await q.waitForSelector(".display-pop");
    eq(await q.locator(".dp-reset").isVisible(), true, "på en ändrad tavla: Reset");
    await open.closeAll();
  }

  group("segmentkontrollen har ett namn");
  {
    const p = await open("");
    await p.locator("#displayBtn").click();
    await p.waitForSelector(".display-pop");
    eq(await p.evaluate(() => document.querySelector(".display-pop .segmented").getAttribute("aria-label")), "Layout", "gruppen heter Layout");
    await open.closeAll();
  }

  group("props=none lämnar ingen tom rad på korten");
  {
    const p = await open("?props=none");
    eq(await p.evaluate(() => [...document.querySelectorAll(".card .card-meta")].filter((m) => !m.childNodes.length).length), 0, "inga tomma card-meta");
    await open.closeAll();
  }

  group("fokus följer rätt knapp i sorteringskedjan");
  {
    // Icon-only buttons shared one key, so focus after Move up went to the first row's Remove.
    const p = await open("?sort=priority,title,updated");
    await p.locator("#displayBtn").click();
    await p.waitForSelector(".display-pop");
    await p.locator(".dp-row").filter({ hasText: "Ordering" }).click();
    await p.waitForTimeout(200);
    const up = p.locator('.display-pop button[title^="Move"]').last();
    const name = await up.getAttribute("title");
    await up.focus();
    await p.keyboard.press("Enter");
    await p.waitForTimeout(250);
    eq(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute("title")), name, "fokus står på samma knapp");
    await open.closeAll();
  }
}
