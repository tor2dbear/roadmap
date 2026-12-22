// Search, the ⌘K palette, the keyboard and its help. Findings from the review of that
// surface, each with a check that fails on the old code.
import { githubStub } from "./fixture.mjs";
import { group, eq, ok } from "./assert.mjs";

const q = (s) => "?q=" + encodeURIComponent(s);
const query = (p) => p.evaluate(() => new URLSearchParams(location.search).get("q"));
async function palette(p) {
  await p.keyboard.press("Control+k");
  await p.waitForTimeout(250);
}

export async function run({ open }) {
  group("att öppna och stänga ⌘K behåller en länks fritext");
  {
    // Close dropped every text term, including the ones a link had set: `?q=ui`, ⌘K,
    // Escape gave the whole board.
    for (const s of ["ui", "ui status:now", '"two words"', "-ship status:now"]) {
      const p = await open(q(s));
      const before = await query(p);
      await palette(p);
      await p.keyboard.press("Escape");
      await p.waitForTimeout(250);
      eq(await query(p), before, `${s}: frågan är oförändrad`);
      await open.closeAll();
    }
  }

  group("att skriva i ⌘K tar inte bort negerad fritext");
  {
    // `-ship` was neither in the box nor in the kept terms, and the first keystroke removed it.
    const p = await open(q("-ship status:now"));
    await palette(p);
    await p.keyboard.type("f");
    await p.waitForTimeout(250);
    ok(/-ship/.test(await query(p) || ""), `-ship står kvar: ${await query(p)}`);
    await open.closeAll();
  }

  group("Enter utan vald rad stänger paletten och behåller sökningen");
  {
    // It blurred the box and left the overlay up, with focus on <body>.
    const p = await open("");
    await palette(p);
    await p.keyboard.type("zzzznomatch");
    await p.waitForTimeout(250);
    await p.keyboard.press("Enter");
    await p.waitForTimeout(250);
    const s = await p.evaluate(() => ({ open: !document.getElementById("cmdkOverlay").hidden, q: new URLSearchParams(location.search).get("q") }));
    eq(s, { open: false, q: "zzzznomatch" }, "paletten stängd, sökningen kvar");
    await open.closeAll();
  }

  group("snabbskapande behåller titelns skiftläge");
  {
    const p = await open("", { token: true, github: githubStub().handler });
    await p.waitForTimeout(300);
    await palette(p);
    await p.keyboard.type("Fix Login Bug on iOS");
    await p.waitForTimeout(300);
    const row = await p.evaluate(() => (document.querySelector("#cmdkOverlay .suggest-create") || {}).textContent || "");
    ok(/Fix Login Bug on iOS/.test(row), `raden visar titeln som den skrevs: ${row}`);
    await open.closeAll();
  }

  group("två ord ger förslag när de ger kort");
  {
    const p = await open("", { data: (d) => { d.items.find((i) => i.id === "alpha/a-now").title = "Don't ship on Friday"; return d; } });
    await palette(p);
    await p.keyboard.type("ship friday");
    await p.waitForTimeout(300);
    const rows = await p.evaluate(() => [...document.querySelectorAll("#cmdkOverlay .row")].map((r) => r.textContent));
    ok(rows.some((t) => /Don't ship on Friday/.test(t)), `förslaget finns: ${JSON.stringify(rows.slice(0, 4))}`);
    // A quoted phrase is one term, on the board and here (Codex, #90).
    await p.keyboard.press("Control+a");
    await p.keyboard.type('"ship friday"');
    await p.waitForTimeout(300);
    const quoted = await p.evaluate(() => [...document.querySelectorAll("#cmdkOverlay .row")].map((r) => r.textContent));
    ok(!quoted.some((t) => /Don't ship on Friday/.test(t)), `en citerad fras föreslår inte titeln utan frasen: ${JSON.stringify(quoted.slice(0, 4))}`);
    await open.closeAll();
  }

  group("Escape under en IME-komposition stänger ingenting");
  {
    // Escape abandons a conversion; it closed the palette, query and all.
    const p = await open("");
    await palette(p);
    await p.evaluate(() => document.getElementById("search").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, keyCode: 229, bubbles: true })));
    await p.waitForTimeout(200);
    eq(await p.evaluate(() => !document.getElementById("cmdkOverlay").hidden), true, "paletten står kvar");
    await open.closeAll();
  }

  group("hjälpen listar det tangenterna gör, och lämnar tillbaka fokus");
  {
    const rows = async (p) => p.evaluate(() => [...document.querySelectorAll(".sc-row")].map((r) => r.textContent.replace(/\s+/g, " ").trim()));
    const p = await open("");
    await p.locator(".focusbtn").first().focus();
    const before = await p.evaluate(() => document.activeElement.textContent.trim().slice(0, 20));
    await p.keyboard.press("?");
    await p.waitForTimeout(200);
    const read = await rows(p);
    ok(read.some((t) => /Go to Standalone/.test(t)), `G S finns i hjälpen: ${JSON.stringify(read)}`);
    ok(!read.some((t) => /Capture a new puck/.test(t)), "C listas inte för en läsare utan token");
    ok(!read.some((t) => /⌘/.test(t)) || /Mac/.test(await p.evaluate(() => navigator.platform)), "⌘ bara på Mac");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    eq(await p.evaluate(() => document.activeElement && document.activeElement.textContent.trim().slice(0, 20)), before, "fokus tillbaka där det var");
    await open.closeAll();
  }

  group("ett tangentnedtryck utan key kastar inte");
  {
    const p = await open("");
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.evaluate(() => document.dispatchEvent(new Event("keydown", { bubbles: true })));
    await p.waitForTimeout(150);
    eq(errors, [], "inga fel");
    await open.closeAll();
  }

  group("G följt av en annan tangent kör inte den tangentens kommando");
  {
    // `g` then `p` on a puck page opened the priority picker when Parents was not a jump.
    const p = await open("#alpha/a-now", { token: true, github: githubStub().handler, data: (d) => { d.items = d.items.filter((i) => !(i.children || []).length); d.items.forEach((i) => { i.parent = null; i.parentRef = null; }); return d; } });
    await p.waitForTimeout(300);
    await p.keyboard.press("g");
    await p.keyboard.press("p");
    await p.waitForTimeout(250);
    eq(await p.locator(".pop, .sheet").count(), 0, "ingen väljare öppnas");
    await open.closeAll();
  }

  group("paletten lämnar tillbaka fokus, och ✕ tar bara texten");
  {
    // The hidden box kept focus when a key in it closed the palette.
    const p = await open("");
    await p.locator(".focusbtn").first().focus();
    const before = await p.evaluate(() => document.activeElement.textContent.trim().slice(0, 20));
    await palette(p);
    await p.keyboard.type("x");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(250);
    eq(await p.evaluate(() => document.activeElement && document.activeElement.textContent.trim().slice(0, 20)), before, "fokus tillbaka där det var");
    await open.closeAll();
    // ✕ cleared every filter; then Escape put the link's text back without them.
    const r = await open(q("ui status:now"));
    await palette(r);
    await r.locator("#searchClear").dispatchEvent("pointerdown");
    await r.waitForTimeout(200);
    await r.keyboard.press("Escape");
    await r.waitForTimeout(250);
    eq(await query(r), "status:now", "✕ tog texten, filtret står kvar");
    await open.closeAll();
  }

  group("Enter som bekräftar en IME-komposition väljer ingen rad");
  {
    const p = await open("", { token: true, github: githubStub().handler });
    await p.waitForTimeout(300);
    await palette(p);
    await p.keyboard.type("ship");
    await p.waitForTimeout(250);
    await p.evaluate(() => document.getElementById("search").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, keyCode: 229, bubbles: true })));
    await p.waitForTimeout(250);
    const s = await p.evaluate(() => ({ palette: !document.getElementById("cmdkOverlay").hidden, panel: document.body.classList.contains("modal-open"), hash: location.hash }));
    eq(s, { palette: true, panel: false, hash: "" }, "paletten står kvar och inget valdes");
    await open.closeAll();
  }
}
