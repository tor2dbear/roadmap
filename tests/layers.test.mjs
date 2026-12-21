// Lagren ovanpå tavlan: popovrar och ark, paneler, paletten och hjälpen. Vem som äger
// Escape, vart fokus tar vägen och vad som scrollar under dem. Fynd från granskningen av
// scrollytan, var och en med ett test som fäller den gamla koden.
import { group, eq, ok } from "./assert.mjs";
import { githubStub } from "./fixture.mjs";

const läge = (p) => p.evaluate(() => ({
  ytor: document.querySelectorAll(".pop, .sheet").length,
  panel: !!document.querySelector(".token-panel"),
  puck: document.body.classList.contains("viewing-puck"),
  modal: document.body.classList.contains("modal-open"),
}));

export async function run({ open }) {
  group("Escape i en väljare inne i en panel stänger väljaren, inte pucken bakom");
  {
    // Ytan väjde för varje öppen panel och panelen för varje öppen yta, så Escape i New
    // pucks repoväljare föll igenom båda till pucken bakom: den stängdes, `modal-open`
    // försvann medan panelen stod kvar, och ett `c` ersatte sedan den halvskrivna panelen.
    for (const vp of [{ width: 1400, height: 900 }, { width: 390, height: 844 }]) {
      const gh = githubStub();
      const p = await open("#alpha/a-now", { token: true, github: gh.handler, viewport: vp, hasTouch: vp.width < 640 });
      await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
      await p.keyboard.press("c");
      await p.waitForSelector(".token-panel");
      await p.locator(".token-panel input").first().fill("Halvskriven puck");
      await p.locator(".token-panel .pick-chip").first().click();
      await p.waitForSelector(".pop, .sheet");
      // A surface listens from the turn after it opens, and a key pressed before that is
      // not yet its own. Waited for, or a slow runner measures the race and not the layers.
      await p.waitForTimeout(300);
      await p.keyboard.press("Escape");
      await p.waitForTimeout(250);
      eq(await läge(p), { ytor: 0, panel: true, puck: true, modal: true },
        `${vp.width}px: väljaren stängs, panelen och pucken står kvar`);
      eq(await p.locator(".token-panel input").first().inputValue(), "Halvskriven puck", `${vp.width}px: och det skrivna finns kvar`);
      await open.closeAll();
    }
  }

  group("en yta som stängs innan den hunnit lyssna lämnar ingen lyssnare kvar");
  {
    // Lyssnarna läggs till ett varv efter öppnandet. Stängd i samma varv tog `close()` bort
    // lyssnare som inte fanns än, och sedan lades de till ändå — med en Escape-hanterare
    // som svalde varje Escape resten av sessionen.
    const gh = githubStub();
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.evaluate(() => {
      const chip = [...document.querySelectorAll(".pick-chip")].find((c) => c.querySelector(".status-pill") && c.offsetParent);
      chip.click(); chip.click();
    });
    await p.waitForTimeout(250);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(250);
    eq((await läge(p)).puck, false, "Escape stänger pucken efteråt");
    await open.closeAll();
  }

  group("ett kortkommando som öppnar en väljare lägger fokus i den");
  {
    // `s`, `p` och `a` klickade på fältets knapp med fokus kvar på <body>: popovern öppnades,
    // men första valet låg 28 Tab bort, och när den stängdes fanns ingen knapp att återvända till.
    const gh = githubStub();
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    // The permissions probe rebuilds the rail when it answers; pressed before that, the
    // key races the rebuild rather than measuring where focus goes.
    while (gh.log.filter((l) => /^GET \/repos\/acme\/[^/]+$/.test(l)).length < 3) await p.waitForTimeout(50);
    await p.waitForTimeout(200);
    for (const [tangent, fält] of [["s", "status"], ["p", "priority"], ["a", "agent"]]) {
      await p.keyboard.press(tangent);
      await p.waitForSelector(".pop .pick-mi");
      const inne = await p.evaluate(() => !!document.activeElement.closest(".pop") && document.activeElement.classList.contains("pick-mi"));
      ok(inne, `${tangent}: fokus står på ett val i väljaren`);
      await p.keyboard.press("Escape");
      await p.waitForTimeout(200);
      const tillbaka = await p.evaluate((f) => {
        const a = document.activeElement;
        return { här: !!(a && a.closest && a.closest('.prop[data-field="' + f + '"]')), var: a ? a.tagName + "." + a.className : "-" };
      }, fält);
      ok(tillbaka.här, `${tangent}: och går tillbaka till fältet när den stängs (${tillbaka.var})`);
    }
    await open.closeAll();
  }

  group("ingenting mäts medan tavlan är tom");
  {
    // `relockScroll` läste porten mellan tömningen och fyllningen — just det glapp regeln
    // i `renderBoard` förbjuder. Byte av layout inne i Display-arket på en telefon.
    const många = (d) => {
      const bas = d.items[0];
      for (let i = 0; i < 60; i++) d.items.push({ ...structuredClone(bas), id: "alpha/x-" + i, slug: "x-" + i, title: "Puck " + i });
      d.total = d.items.length;
      return d;
    };
    const p = await open("", { data: många, viewport: { width: 390, height: 844 }, hasTouch: true });
    await p.evaluate(() => {
      window.__läst = 0;
      const b = document.getElementById("board");
      const d = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
      Object.defineProperty(Element.prototype, "scrollTop", {
        get() { if (b.childElementCount === 0) window.__läst++; return d.get.call(this); },
        set(v) { d.set.call(this, v); }, configurable: true,
      });
    });
    await p.locator("#displayBtn").click();
    await p.waitForSelector(".sheet");
    await p.locator(".sheet").getByText("List", { exact: true }).click();
    await p.waitForTimeout(300);
    eq(await p.evaluate(() => window.__läst), 0, "ingen scrollTop läses mellan tömning och fyllning");
    await open.closeAll();
  }

  group("hjulet: skift betyder i sidled, och en öppen popover äger sitt hjul");
  {
    const många = (d) => {
      const bas = d.items[0];
      for (let i = 0; i < 120; i++) {
        d.items.push({ ...structuredClone(bas), id: "alpha/x-" + i, slug: "x-" + i, title: "Puck " + i + " med en lagom lång titel",
          status: ["now", "next", "later"][i % 3] });
      }
      d.total = d.items.length;
      return d;
    };
    const k = await open("", { data: många, viewport: { width: 1000, height: 600 } });
    const mät = () => k.evaluate(() => ({
      sida: document.getElementById("port").scrollLeft,
      kolumn: document.querySelectorAll(".column .cards")[1].scrollTop,
    }));
    // Över en kolumnrubrik: webbläsaren skrollar `#port` i sidled av sig själv, och
    // vidarebefordringen flyttade kolumnen nedåt i samma gest — två axlar av en.
    const huvud = await k.locator(".column .col-head").nth(1).boundingBox();
    await k.mouse.move(huvud.x + 20, huvud.y + huvud.height / 2);
    const före = await mät();
    await k.keyboard.down("Shift");
    await k.mouse.wheel(0, 100);
    await k.keyboard.up("Shift");
    await k.waitForTimeout(300);
    eq((await mät()).kolumn, före.kolumn, "skift+hjul över en kolumnrubrik flyttar inte kolumnen nedåt");
    // Över menyraden: i kanban går porten bara i sidled, och skift+hjul flyttade ingenting.
    const rad = await k.locator(".topbar").boundingBox();
    await k.mouse.move(rad.x + rad.width / 2, rad.y + rad.height / 2);
    const före2 = await mät();
    await k.keyboard.down("Shift");
    await k.mouse.wheel(0, 100);
    await k.keyboard.up("Shift");
    await k.waitForTimeout(300);
    ok((await mät()).sida > före2.sida, "skift+hjul över menyraden flyttar tavlan i sidled");
    await open.closeAll();

    // En öppen popover är ett lager ovanför menyraden den sitter i. Tre hack över
    // Display-menyn skrollade listan 300px bakom den.
    const l = await open("?layout=list", { data: många, viewport: { width: 1200, height: 700 } });
    await l.locator("#displayBtn").click();
    await l.waitForSelector(".pop");
    // Placed and fitted after it is drawn; the box is read once it has settled, or the
    // pointer lands where the menu was a frame ago — over the topbar.
    await l.waitForTimeout(300);
    const ruta = await l.locator(".pop").first().boundingBox();
    await l.mouse.move(ruta.x + ruta.width / 2, ruta.y + ruta.height / 2);
    ok(await l.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest(".pop"), [ruta.x + ruta.width / 2, ruta.y + ruta.height / 2]),
      "pekaren står över menyn");
    await l.mouse.move(ruta.x + ruta.width / 2, ruta.y + ruta.height / 2);
    for (let i = 0; i < 3; i++) await l.mouse.wheel(0, 100);
    await l.waitForTimeout(300);
    eq(await l.evaluate(() => document.getElementById("work").scrollTop), 0, "hjul över Display-menyn skrollar inte listan bakom");
    await open.closeAll();
  }

  group("puck till puck: sidan är ett tabbstopp när den har något att skrolla");
  {
    // Stoppet avgjordes bara på vägen in från tavlan. Från puck till puck behöll det den
    // förra puckens svar: en lång puck efter en kort saknade stopp med 2199px att skrolla.
    const lång = (d) => {
      d.items.find((i) => i.slug === "a-now").body = Array.from({ length: 200 }, (_, i) => "Rad " + i + " av en lång brödtext.").join("\n\n");
      return d;
    };
    for (const layout of ["board", "list"]) {
      const p = await open((layout === "list" ? "?layout=list" : "") + "#alpha/a-next", { data: lång });
      await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
      const stopp = () => p.evaluate(() => {
        const w = document.getElementById("work");
        return { stopp: w.getAttribute("tabindex") === "0", räckvidd: w.scrollHeight - w.clientHeight > 1 };
      });
      await p.evaluate(() => { location.hash = "#alpha/a-now"; });
      await p.waitForTimeout(400);
      eq(await stopp(), { stopp: true, räckvidd: true }, `${layout}: en lång puck efter en kort är ett stopp`);
      await p.evaluate(() => { location.hash = "#alpha/a-next"; });
      await p.waitForTimeout(400);
      eq(await stopp(), { stopp: false, räckvidd: false }, `${layout}: och en kort efter en lång är det inte`);
      await open.closeAll();
    }
  }

  group("när ett övre lager stängs hamnar fokus i lagret under");
  {
    // Paletten över filterarket: Escape stängde paletten, arket stod kvar som modalt lager,
    // och fokus föll på <body> med resten av appen inert.
    const p = await open("", { viewport: { width: 390, height: 844 }, hasTouch: true });
    await p.locator("#filterBtn").click();
    await p.waitForSelector(".sheet");
    await p.keyboard.press("Meta+k");
    await p.waitForFunction(() => { const o = document.querySelector(".cmdk, #cmdk"); return o && !o.hidden; }, null, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(200);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
    const var_ = await p.evaluate(() => ({ ark: !!document.querySelector(".sheet"), iArket: !!document.activeElement.closest(".sheet") }));
    eq(var_, { ark: true, iArket: true }, "arket står kvar och fokus är i det");
    await open.closeAll();
  }

  group("ingen av ytornas kontroller målar hover på en pekskärm");
  {
    // Ett iPad-format: pekskärm, men så brett att väljarna är popovrar och inte ark. `.row`,
    // `.fp-row`/`.fp-back`, `.pick-chip.editable` och railens `.linklike` målade en
    // bakgrund av `:hover` utan `(hover: hover)`, och på touch fastnar den efter tappet —
    // i etiketternas flerval låg tvätten kvar på raden man just tryckte på. Samma svep som
    // listans test i tree.test.mjs, och det säger vad det såg.
    const gh = githubStub();
    const p = await open("#alpha/a-now", { token: true, github: gh.handler, viewport: { width: 820, height: 1180 }, hasTouch: true });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    while (gh.log.filter((l) => /^GET \/repos\/acme\/[^/]+$/.test(l)).length < 3) await p.waitForTimeout(50);
    await p.waitForTimeout(200);
    eq(await p.evaluate(() => matchMedia("(hover: hover)").matches), false, "mätningen görs i en vy utan pekare");
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const sett = [], målar = [];
    let nr = 0;
    const svep = async (selector) => {
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
      for (const id of nodeIds) {
        const m = String(nr++);
        await cdp.send("DOM.setAttributeValue", { nodeId: id, name: "data-sweep", value: m });
        const läs = () => p.evaluate((m) => {
          const e = document.querySelector('[data-sweep="' + m + '"]');
          return e ? { bg: getComputedStyle(e).backgroundColor, kl: e.className.trim() } : null;
        }, m);
        const före = await läs();
        await cdp.send("CSS.forcePseudoState", { nodeId: id, forcedPseudoClasses: ["hover"] });
        const efter = await läs();
        await cdp.send("CSS.forcePseudoState", { nodeId: id, forcedPseudoClasses: [] });
        if (!före || !efter) continue;
        if (!sett.includes(efter.kl)) sett.push(efter.kl);
        if (före.bg !== efter.bg) målar.push(efter.kl + ": " + före.bg + " → " + efter.bg);
      }
    };
    await svep(".work .prop button");
    await p.locator(".issue-editbtn:visible", { hasText: /^Edit$/ }).first().click();
    await p.waitForSelector(".pop .row");
    await svep(".pop button");
    await p.evaluate(() => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); document.body.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await p.waitForTimeout(200);
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.body.classList.contains("viewing-puck"));
    await p.locator("#filterBtn").click();
    await p.waitForSelector(".pop .fp-row");
    await svep(".pop button");
    ["row", "fp-row", "pick-chip", "linklike"].forEach((k) => {
      ok(sett.some((c) => c.split(" ").includes(k)), `svepet nådde .${k}: ${JSON.stringify(sett)}`);
    });
    eq(målar, [], `ingen av dem får en bakgrund av :hover: ${JSON.stringify(målar)}`);
    await open.closeAll();
  }

  group("en sökväljare med lite plats skrollar sin lista, inte sig själv");
  {
    // Kapad mot fönstret fick hela skalet en skrollist runt listans egen, och att skrolla
    // den tog sökfältet och de valda etiketterna ur bild. Mätt vid 1400×500: skal 286/199,
    // lista 851/230 — båda skrollade.
    const etiketter = (d) => {
      d.items.forEach((it, i) => { it.tags = Array.from({ length: 8 }, (_, j) => "etikett-" + (i * 8 + j)); });
      return d;
    };
    const gh = githubStub();
    const p = await open("#alpha/a-now", { token: true, github: gh.handler, data: etiketter, viewport: { width: 1400, height: 500 } });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    while (gh.log.filter((l) => /^GET \/repos\/acme\/[^/]+$/.test(l)).length < 3) await p.waitForTimeout(50);
    await p.waitForTimeout(200);
    await p.locator(".issue-editbtn:visible", { hasText: /^Edit$/ }).first().click();
    await p.waitForSelector(".pop .pick-list");
    await p.waitForTimeout(200);
    const m = await p.evaluate(() => {
      const pop = document.querySelector(".pop");
      const skrollar = [pop, ...pop.querySelectorAll("*")].filter((n) =>
        /auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1);
      const fält = pop.querySelector(".fp-search").getBoundingClientRect(), ruta = pop.getBoundingClientRect();
      return { skrollar: skrollar.map((n) => n.className.split(" ")[0]), fältSyns: fält.top >= ruta.top && fält.bottom <= ruta.bottom,
        iFönstret: ruta.bottom <= innerHeight + 1 };
    });
    eq(m, { skrollar: ["pick-list"], fältSyns: true, iFönstret: true }, "en skrollyta, listan, och sökfältet står kvar");
    // …och listan behåller sin plats när den passas om. Att välja en etikett långt ner
    // ändrar etikettraden, ytan mäts om, och mätt okapad klämdes listans offset till den
    // högre lådans räckvidd — raden man just tryckt på skrollade ur bild.
    const före = await p.evaluate(() => { const l = document.querySelector(".pop .pick-list"); l.scrollTop = l.scrollHeight; return l.scrollTop; });
    await p.evaluate(() => {
      const l = document.querySelector(".pop .pick-list"), r = l.getBoundingClientRect();
      const rad = [...l.querySelectorAll(".row")].reverse().find((e) => { const b = e.getBoundingClientRect(); return b.top >= r.top && b.bottom <= r.bottom; });
      rad.click();
    });
    await p.waitForTimeout(300);
    const efter = await p.evaluate(() => document.querySelector(".pop .pick-list").scrollTop);
    ok(Math.abs(efter - före) < 40, `listan står kvar där den var: ${före} → ${efter}`);
    await open.closeAll();
  }
}
