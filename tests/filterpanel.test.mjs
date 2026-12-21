// Filterytan som en rundtur: frågan, chipsen och panelen. Fynd från granskningen av
// filterytan, var och en med ett test som fäller den gamla koden.
import { group, eq, ok } from "./assert.mjs";

const läge = (p) => p.evaluate(() => ({
  q: new URLSearchParams(location.search).get("q"),
  chips: [...document.querySelectorAll(".fchip-label")].map((c) => c.textContent.trim()),
  kort: [...document.querySelectorAll("#board [data-id]")].map((e) => e.dataset.id).sort(),
}));
async function facett(p, namn) {
  await p.locator("#filterBtn").click();
  await p.waitForTimeout(200);
  await p.locator(".fp-row").filter({ hasText: new RegExp(`^${namn}`) }).click();
  await p.waitForTimeout(150);
}
const rad = (p, namn) => p.locator(".fp-val").filter({ has: p.locator(".fp-vlabel", { hasText: new RegExp(`^${namn}$`) }) });
async function kryssa(p, namn) { await rad(p, namn).locator("input").click(); await p.waitForTimeout(200); }
const q = (s) => "?q=" + encodeURIComponent(s);

export async function run({ open }) {
  group("en bock i en blandad is:-term vidgar ELLER, den gör den inte till OCH");
  {
    // `is:stale,member` + Is a parent blev `is:stale is:member,parent`: noll kort.
    const p = await open(q("is:stale,member"), { data: (d) => { d.items.find((i) => i.id === "alpha/a-next").signals = [{ type: "stale" }]; return d; } });
    const före = (await läge(p)).kort;
    await facett(p, "Membership");
    await kryssa(p, "Is a parent");
    const efter = await läge(p);
    eq(efter.q, "is:stale,member,parent", "samma term, ett värde till");
    ok(före.every((id) => efter.kort.includes(id)) && efter.kort.length > före.length, `brädet vidgas: ${före} → ${efter.kort}`);
    await open.closeAll();
  }

  group("att bocka ur ett värde som står i två termer tar bort det");
  {
    // `tag:ui tag:dx`, bocka ur dx: värdet lades till i den första termen i stället.
    const p = await open(q("tag:ui tag:dx"));
    await facett(p, "Labels");
    await kryssa(p, "#dx");
    eq((await läge(p)).q, "tag:ui", "dx är borta ur frågan");
    eq(await rad(p, "#dx").locator("input").isChecked(), false, "och rutan är tom");
    await open.closeAll();
  }

  group("värden med versaler går att välja");
  {
    // Panelen frågade med värdet i dess eget skiftläge mot gemena data: raden doldes,
    // och ett fält med bara sådana värden förlorade hela sin rad.
    const p = await open("", { data: (d) => { const a = d.items.find((i) => i.id === "alpha/a-now"); a.tags = ["UI-Kit"]; a.owner = "TorBear"; return d; } });
    await p.locator("#filterBtn").click();
    await p.waitForTimeout(200);
    ok(await p.locator(".fp-row").filter({ hasText: /^Owner/ }).count() === 1, "Owner-raden finns");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(150);
    await facett(p, "Labels");
    eq(await rad(p, "#UI-Kit").count(), 1, "#UI-Kit erbjuds");
    await kryssa(p, "#UI-Kit");
    const s = await läge(p);
    eq([s.q, s.kort], ["tag:ui-kit", ["alpha/a-now"]], "och filtrerar på det");
    eq(await rad(p, "#UI-Kit").locator("input").isChecked(), true, "och visas ikryssat");
    await open.closeAll();
  }

  group("ett värde grammatiken inte kan stava erbjuds inte");
  {
    // En tagg `a,b` blev `tag:a,b` — "a eller b" — och gick aldrig att bocka ur.
    const p = await open("", { data: (d) => { d.items.find((i) => i.id === "alpha/a-now").tags = ["a,b", 'q"x', "ok"]; return d; } });
    await facett(p, "Labels");
    const etiketter = await p.locator(".fp-vlabel").allTextContents();
    ok(etiketter.includes("#ok") && !etiketter.some((t) => /,|"/.test(t)), `bara det som går att skriva: ${etiketter}`);
    await open.closeAll();
  }

  group("en utesluten term visas, och en bock ersätter den");
  {
    const p = await open(q("-tag:ui"));
    await facett(p, "Labels");
    ok(/excluded/.test(await rad(p, "#ui").textContent()), "raden säger att den är utesluten");
    await kryssa(p, "#ui");
    eq((await läge(p)).q, "tag:ui", "en bock blir tag:ui, inte -tag:ui tag:ui");
    await open.closeAll();
  }

  group("sökningen i en facett läser det raden visar");
  {
    // Parent söktes på id, men raden visar titeln.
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
    await facett(p, "Parent");
    const sök = p.locator(".fp-search");
    if (await sök.count()) {
      await sök.fill("Epic Number 3");
      await p.waitForTimeout(150);
      ok(await p.locator(".fp-vlabel", { hasText: "Epic Number 3" }).count() === 1, "titeln hittas");
    } else ok(false, "Parent har en sökruta med elva värden");
    await open.closeAll();
  }

  group("Escape på nivå två går en nivå tillbaka");
  {
    const p = await open("");
    await facett(p, "Labels");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    const s = await p.evaluate(() => ({
      öppen: !!document.querySelector(".pop, .sheet"),
      rader: document.querySelectorAll(".fp-row").length,
      fokus: document.activeElement && document.activeElement.textContent.trim().slice(0, 12),
    }));
    ok(s.öppen && s.rader > 0, `ytan står kvar på nivå ett: ${JSON.stringify(s)}`);
    ok(/^Labels/.test(s.fokus || ""), `och fokus står på raden man kom från: ${s.fokus}`);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    eq(await p.evaluate(() => !!document.querySelector(".pop, .sheet")), false, "nästa Escape stänger");
    await open.closeAll();
  }

  group("fokus överlever en bock");
  {
    const p = await open("");
    await facett(p, "Labels");
    await rad(p, "#ui").locator("input").focus();
    await p.keyboard.press("Space");
    await p.waitForTimeout(200);
    eq(await p.evaluate(() => document.activeElement && document.activeElement.dataset.value), "ui", "rutan som bockades har fokus kvar");
    await open.closeAll();
  }

  group("en plats som ingen rad i sidomenyn visar får ett chip");
  {
    // `repo:nope` gav ett tomt bräde utan chip och utan Clear all.
    for (const s of ["repo:nope", "agent:nope", "repo:alpha repo:beta"]) {
      const p = await open(q(s));
      ok((await läge(p)).chips.length > 0, `${s}: syns som chip`);
      await open.closeAll();
    }
    const p = await open(q("repo:alpha"));
    eq((await läge(p)).chips, [], "repo:alpha syns i sidomenyn, inte som chip");
    await open.closeAll();
  }

  group("⌘K visar citerad text som citerad text");
  {
    // Rutan visade `"-wip"` som `-wip`, och nästa tangent läste det som en negation.
    const p = await open(q('"-wip"'));
    await p.keyboard.press("Control+k");
    await p.waitForTimeout(250);
    eq(await p.evaluate(() => document.getElementById("search").value), '"-wip"', "rutan stavar texten som text");
    await p.keyboard.press("End");
    await p.keyboard.type(" ");
    await p.waitForTimeout(300);
    eq((await läge(p)).q, '"-wip"', "och frågan är fortfarande text efter ett mellanslag");
    await open.closeAll();
  }

  group("en plats får ett chip när sidomenyn inte trycker ned någon rad");
  {
    // Ett kortnamn skrivet i ⌘K pressar ingen rad (raden pressas bara av owner/namn), och
    // en disciplin vars puckar alla landat har ingen rad alls.
    const kort = await open("");
    await kort.keyboard.press("Control+k");
    await kort.waitForTimeout(250);
    await kort.keyboard.type("repo:alpha");
    await kort.waitForTimeout(300);
    await kort.keyboard.press("Escape");
    await kort.waitForTimeout(200);
    const s = await kort.evaluate(() => ({
      q: new URLSearchParams(location.search).get("q"),
      tryckt: document.querySelectorAll('.chip.repo[aria-pressed="true"]').length,
      chips: document.querySelectorAll(".fchip-label").length,
    }));
    ok(s.tryckt > 0 || s.chips > 0, `filtret syns någonstans: ${JSON.stringify(s)}`);
    await open.closeAll();
    const p = await open(q("agent:backend"), { data: (d) => { d.items.forEach((i) => { if (i.agent === "backend") i.status = "done"; }); return d; } });
    ok((await läge(p)).chips.length > 0, "agent:backend utan levande puckar syns som chip");
    await open.closeAll();
  }
}
