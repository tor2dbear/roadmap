// The filter surface as a round trip: the query, the chips and the panel. Findings from the
// filter-surface review, each with a check that fails on the old code.
import { group, eq, ok } from "./assert.mjs";

const state = (p) => p.evaluate(() => ({
  q: new URLSearchParams(location.search).get("q"),
  chips: [...document.querySelectorAll(".fchip-label")].map((c) => c.textContent.trim()),
  cards: [...document.querySelectorAll("#board [data-id]")].map((e) => e.dataset.id).sort(),
}));
async function openFacet(p, name) {
  await p.locator("#filterBtn").click();
  await p.waitForTimeout(200);
  await p.locator(".fp-row").filter({ hasText: new RegExp(`^${name}`) }).click();
  await p.waitForTimeout(150);
}
const valueRow = (p, name) => p.locator(".fp-val").filter({ has: p.locator(".fp-vlabel", { hasText: new RegExp(`^${name}$`) }) });
async function tick(p, name) { await valueRow(p, name).locator("input").click(); await p.waitForTimeout(200); }
const q = (s) => "?q=" + encodeURIComponent(s);

export async function run({ open }) {
  group("en bock i en blandad is:-term vidgar ELLER, den gör den inte till OCH");
  {
    // `is:stale,member` + Is a parent became `is:stale is:member,parent`: no cards.
    const p = await open(q("is:stale,member"), { data: (d) => { d.items.find((i) => i.id === "alpha/a-next").signals = [{ type: "stale" }]; return d; } });
    const before = (await state(p)).cards;
    await openFacet(p, "Membership");
    await tick(p, "Is a parent");
    const after = await state(p);
    eq(after.q, "is:stale,member,parent", "samma term, ett värde till");
    ok(before.every((id) => after.cards.includes(id)) && after.cards.length > before.length, `brädet vidgas: ${before} → ${after.cards}`);
    await open.closeAll();
  }

  group("att bocka ur ett värde som står i två termer tar bort det");
  {
    // `tag:ui tag:dx`, untick dx: the value was added to the first term instead.
    const p = await open(q("tag:ui tag:dx"));
    await openFacet(p, "Labels");
    await tick(p, "#dx");
    eq((await state(p)).q, "tag:ui", "dx är borta ur frågan");
    eq(await valueRow(p, "#dx").locator("input").isChecked(), false, "och rutan är tom");
    await open.closeAll();
  }

  group("värden med versaler går att välja");
  {
    // The panel asked with the value in its own case against lowercased data: the row was
    // hidden, and a field with only such values lost its whole row.
    const p = await open("", { data: (d) => { const a = d.items.find((i) => i.id === "alpha/a-now"); a.tags = ["UI-Kit"]; a.owner = "TorBear"; return d; } });
    await p.locator("#filterBtn").click();
    await p.waitForTimeout(200);
    ok(await p.locator(".fp-row").filter({ hasText: /^Owner/ }).count() === 1, "Owner-raden finns");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(150);
    await openFacet(p, "Labels");
    eq(await valueRow(p, "#UI-Kit").count(), 1, "#UI-Kit erbjuds");
    await tick(p, "#UI-Kit");
    const s = await state(p);
    eq([s.q, s.cards], ["tag:ui-kit", ["alpha/a-now"]], "och filtrerar på det");
    eq(await valueRow(p, "#UI-Kit").locator("input").isChecked(), true, "och visas ikryssat");
    await open.closeAll();
  }

  group("ett värde grammatiken inte kan stava erbjuds inte");
  {
    // A tag `a,b` became `tag:a,b` — "a or b" — and could never be unticked.
    const p = await open("", { data: (d) => { d.items.find((i) => i.id === "alpha/a-now").tags = ["a,b", 'q"x', "ok"]; return d; } });
    await openFacet(p, "Labels");
    const labels = await p.locator(".fp-vlabel").allTextContents();
    ok(labels.includes("#ok") && !labels.some((t) => /,|"/.test(t)), `bara det som går att skriva: ${labels}`);
    await open.closeAll();
  }

  group("en utesluten term visas, och en bock ersätter den");
  {
    const p = await open(q("-tag:ui"));
    await openFacet(p, "Labels");
    ok(/excluded/.test(await valueRow(p, "#ui").textContent()), "raden säger att den är utesluten");
    await tick(p, "#ui");
    eq((await state(p)).q, "tag:ui", "en bock blir tag:ui, inte -tag:ui tag:ui");
    await open.closeAll();
  }

  group("sökningen i en facett läser det raden visar");
  {
    // Parent was searched by id, but the row shows the title.
    const p = await open("", { data: (d) => {
      for (let i = 0; i < 10; i++) {
        const k = structuredClone(d.items.find((x) => x.id === "alpha/a-parent"));
        k.id = "alpha/p" + i; k.slug = "p" + i; k.title = "Epic Number " + i; k.children = ["alpha/c" + i];
        const c = structuredClone(d.items.find((x) => x.id === "alpha/a-now"));
        c.id = "alpha/c" + i; c.slug = "c" + i; c.title = "Del " + i; c.parent = "p" + i; c.parentRef = k.id; c.children = [];
        d.items.push(k, c);
      }
      return d;
    } });
    await openFacet(p, "Parent");
    const search = p.locator(".fp-search");
    if (await search.count()) {
      await search.fill("Epic Number 3");
      await p.waitForTimeout(150);
      ok(await p.locator(".fp-vlabel", { hasText: "Epic Number 3" }).count() === 1, "titeln hittas");
    } else ok(false, "Parent har en sökruta med elva värden");
    await open.closeAll();
  }

  group("Escape på nivå två går en nivå tillbaka");
  {
    const p = await open("");
    await openFacet(p, "Labels");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    const s = await p.evaluate(() => ({
      open: !!document.querySelector(".pop, .sheet"),
      rows: document.querySelectorAll(".fp-row").length,
      focus: document.activeElement && document.activeElement.textContent.trim().slice(0, 12),
    }));
    ok(s.open && s.rows > 0, `ytan står kvar på nivå ett: ${JSON.stringify(s)}`);
    ok(/^Labels/.test(s.focus || ""), `och fokus står på raden man kom från: ${s.focus}`);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    eq(await p.evaluate(() => !!document.querySelector(".pop, .sheet")), false, "nästa Escape stänger");
    await open.closeAll();
  }

  group("fokus överlever en bock");
  {
    const p = await open("");
    await openFacet(p, "Labels");
    await valueRow(p, "#ui").locator("input").focus();
    await p.keyboard.press("Space");
    await p.waitForTimeout(200);
    eq(await p.evaluate(() => document.activeElement && document.activeElement.dataset.value), "ui", "rutan som bockades har fokus kvar");
    await open.closeAll();
  }

  group("en plats som ingen rad i sidomenyn visar får ett chip");
  {
    // `repo:nope` gave an empty board with no chip and no Clear all.
    for (const s of ["repo:nope", "agent:nope", "repo:alpha repo:beta"]) {
      const p = await open(q(s));
      ok((await state(p)).chips.length > 0, `${s}: syns som chip`);
      await open.closeAll();
    }
    const p = await open(q("repo:alpha"));
    eq((await state(p)).chips, [], "repo:alpha syns i sidomenyn, inte som chip");
    await open.closeAll();
  }

  group("⌘K visar citerad text som citerad text");
  {
    // The box showed `"-wip"` as `-wip`, and the next keystroke read it as a negation.
    const p = await open(q('"-wip"'));
    await p.keyboard.press("Control+k");
    await p.waitForTimeout(250);
    eq(await p.evaluate(() => document.getElementById("search").value), '"-wip"', "rutan stavar texten som text");
    await p.keyboard.press("End");
    await p.keyboard.type(" ");
    await p.waitForTimeout(300);
    eq((await state(p)).q, '"-wip"', "och frågan är fortfarande text efter ett mellanslag");
    await open.closeAll();
  }

  group("en plats får ett chip när sidomenyn inte trycker ned någon rad");
  {
    // A short name typed in ⌘K presses no row (a row is pressed only by owner/name), and a
    // discipline whose pucks have all landed has no row at all.
    const short = await open("");
    await short.keyboard.press("Control+k");
    await short.waitForTimeout(250);
    await short.keyboard.type("repo:alpha");
    await short.waitForTimeout(300);
    await short.keyboard.press("Escape");
    await short.waitForTimeout(200);
    const s = await short.evaluate(() => ({
      q: new URLSearchParams(location.search).get("q"),
      pressed: document.querySelectorAll('.chip.repo[aria-pressed="true"]').length,
      chips: document.querySelectorAll(".fchip-label").length,
    }));
    ok(s.pressed > 0 || s.chips > 0, `filtret syns någonstans: ${JSON.stringify(s)}`);
    await open.closeAll();
    const p = await open(q("agent:backend"), { data: (d) => { d.items.forEach((i) => { if (i.agent === "backend") i.status = "done"; }); return d; } });
    ok((await state(p)).chips.length > 0, "agent:backend utan levande puckar syns som chip");
    await open.closeAll();
  }
}
