// The rule from #21: a whole column missing → the HIDDEN tray. Cards missing inside
// the columns → the chip row. Every assertion here is one half of that sentence.
import { snapshot, trayEye } from "./fixture.mjs";
import { group, eq, ok } from "./assert.mjs";

async function hideColumn(page, label) {
  const col = page.locator(".board > .column:not(.hidden-cols)")
    .filter({ has: page.locator(".col-head h2", { hasText: new RegExp(`^${label}$`, "i") }) });
  await col.locator(".col-more button").click({ force: true });
  await page.getByRole("button", { name: "Hide column" }).click();
  await page.waitForTimeout(150);
}

export async function run({ open }) {
  group("en nyckel som varje objekt ärver svarar inte i en tabell");
  {
    // Every table on the board is indexed by a string from outside, and a plain object
    // answers for `constructor`, `toString` and the rest. `?sort=constructor` killed the
    // board; a puck with `agent: constructor` killed the grouping and had the sidebar
    // count "function Object() { [native code] }1". From tor2dbear/etapp #9, which was
    // measured by hand in a browser there — here it is a test.
    const hel = await open();
    const kolumner = await hel.evaluate(() => document.querySelectorAll(".column").length);
    // A board that dies before its first column never satisfies `open`, so a crash is
    // caught and reported by name here rather than as a timeout that ends the file.
    const försök = async (q, opts) => { try { return await open(q, opts); } catch (e) { return null; } };
    const sort = await försök("?sort=constructor");
    eq(sort && await sort.evaluate(() => document.querySelectorAll(".column").length), kolumner, "?sort=constructor ritar hela tavlan");
    const förgiftad = (p) => {
      p.items[0].agent = "constructor";
      p.items[1].tags = ["constructor", "__proto__"];
      p.items[2].owner = "__proto__";
      return p;
    };
    const räkna = (p) => p.evaluate(() => document.querySelectorAll(".card, .list-row").length);
    const sägerNative = (p) => p.evaluate(() => /native code/.test(document.body.textContent));
    for (const q of ["?group=agent", "?layout=list&group=agent"]) {
      const ren = await räkna(await open(q));
      const p = await försök(q, { data: förgiftad });
      eq(p && await räkna(p), ren, `${q}: varje puck syns, en gång, med en agent som heter constructor`);
      ok(p && !(await sägerNative(p)), `${q}: ingen räknare säger "native code"`);
    }

    // Tags and owners are read by surfaces that only exist once opened: ⌘K counts tags,
    // and the filter panel lists every label and owner with a count. Opened here, with
    // the poisoned puck in the payload — a plain object answered "constructor" with the
    // Object constructor, and the count came out as its source text plus one.
    const p = await försök("", { data: förgiftad });
    ok(p, "tavlan ritas med en tagg och en ägare som heter constructor");
    if (p) {
      await p.keyboard.press("Meta+k");
      await p.waitForTimeout(250);
      await p.keyboard.type("constructor");
      await p.waitForTimeout(300);
      const rader = await p.evaluate(() => [...document.querySelectorAll("#cmdkOverlay .row")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
      ok(rader.some((t) => /constructor/.test(t)), `⌘K hittar taggen: ${JSON.stringify(rader.slice(0, 4))}`);
      ok(!rader.some((t) => /native code|function/.test(t)), `och räknar den som ett tal: ${JSON.stringify(rader.slice(0, 4))}`);
      await p.keyboard.press("Escape");
      await p.waitForTimeout(150);
      // On a plain object `n["__proto__"] = 1` sets the prototype and stores nothing, so
      // a label or an owner by that name vanished from the panel without a word.
      for (const [facett, väntat] of [["Labels", "#__proto__"], ["Owner", "@__proto__"]]) {
        await p.locator("#filterBtn").click();
        await p.waitForTimeout(200);
        await p.locator(".fp-row").filter({ hasText: new RegExp(`^${facett}`) }).click();
        await p.waitForTimeout(200);
        const värden = await p.evaluate(() => [...document.querySelectorAll(".fp-val")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
        ok(värden.some((t) => t.indexOf(väntat) !== -1), `filterpanelens ${facett} listar ${väntat}: ${JSON.stringify(värden.slice(0, 6))}`);
        await p.keyboard.press("Escape");
        await p.waitForTimeout(150);
        await p.keyboard.press("Escape");
        await p.waitForTimeout(150);
      }
    }
    await open.closeAll();
  }

  group("en trasig escape i adressen fäller inte tavlan");
  {
    // decodeURIComponent throws on a malformed escape, and the URL is read before the
    // first paint — so `?q=50%` threw out of the boot and the board stopped at one
    // column. From tor2dbear/etapp #5, lost to the mirror and ported back.
    const hel = await open();
    const kolumner = await hel.evaluate(() => document.querySelectorAll(".column").length);
    for (const q of ["?q=50%", "?q=a%b", "?collapsed=%E0%A4%A"]) {
      const p = await open(q);
      const n = await p.evaluate(() => document.querySelectorAll(".column").length);
      eq(n, kolumner, `${q} ritar hela tavlan`);
    }

    // One bad `%` used to cost the whole value: a link the board wrote (`%3A`) with a
    // hand-typed `100%` after it kept its own escapes encoded and matched nothing.
    // Read back from the address the board writes after boot: `status%3Anow` survives
    // only if it was decoded; kept raw, it is re-encoded as `status%253Anow`.
    const blandat = await open("?q=status%3Anow+100%25x%");
    eq(await blandat.evaluate(() => location.search), "?q=status%3Anow+100%25x%25",
      "de giltiga escapesen avkodas även när en är trasig");

    // `#50%` threw *after* the render, so the board looked right and the hash listeners
    // were never wired. Asked of the listener itself: a puck named in the hash afterwards
    // has to open.
    const hash = await open("#50%");
    const id = await hash.evaluate(() => window.__ROADMAP__.items[0].id);
    await hash.evaluate((x) => { location.hash = x; }, id);
    await hash.waitForFunction(() => document.body.classList.contains("viewing-puck"), null, { timeout: 3000 })
      .catch(() => {});
    ok(await hash.evaluate(() => document.body.classList.contains("viewing-puck")),
      "efter #50% lyssnar tavlan fortfarande på adressen");
    await open.closeAll();
  }

  group("standardbräda");
  {
    const p = await open();
    const s = await snapshot(p);
    eq(s.columns, ["Now", "Next", "Later"], "arkivet av visar bara de levande kolumnerna");
    // Done has three pucks in the fixture, Cancelled one — the tray answers for the
    // archive toggle, which is the hole #21 closed.
    eq(s.tray, ["Done3 archived", "Cancelled1 archived"],
      "facket svarar för arkivväxeln, med antal — och med kategorin som håller dem");
    eq(s.chips, [], "arkivet är inget chip — det är brädans viloläge");
  }

  group("ögat på en arkivkolumn");
  {
    const p = await open();
    await trayEye(p, "Done");
    const s = await snapshot(p);
    eq(s.columns, ["Now", "Next", "Later", "Done", "Cancelled"], "ögat lyfter växeln, inte bara sin egen kolumn");
    eq(s.tray, [], "facket är tomt när ingenting är gömt");
    eq(new URL(p.url()).search, "?done=1", "växeln skrivs till URL:en");
  }

  // The eye above has asserted since it was written that it lifts the *switch* and not
  // just its own column — which is the behaviour. The row over it said `Show Done again`,
  // which is a promise about one column, and that is what was reported: pressing Done
  // showed Cancelled too. The fix is the sign, not the lever: two causes, two sentences.
  group("en arkivrad säger vilken kategori som håller den; en frågegömd gör inte det");
  {
    // One board with both causes on it, so the two rows are read against each other
    // rather than against a remembered board: `-status:later` hides Later, the archive
    // holds Done and Cancelled.
    const p = await open("?q=-status%3Alater");
    const rows = await p.evaluate(() => [...document.querySelectorAll(".hidden-col")].map((r) => ({
      namn: r.querySelector(".hidden-label").textContent,
      antal: r.querySelector(".count").textContent,
      titel: r.title,
    })));
    const by = (n) => rows.find((r) => r.namn === n);
    eq(rows.length, 3, "tre rader: en frågegömd och två arkivgömda");
    eq(by("Later").antal, "2", "den frågegömda raden bär ett rent antal");
    eq(by("Later").titel, "Show Later again", "och lovar sin egen kolumn, vilket är vad ögat ger den");
    eq(by("Done").antal, "3 archived", "arkivraden namnger kategorin i antalet");
    eq(by("Cancelled").antal, "1 archived", "bägge arkivrader, inte bara den som trycktes");
    eq(by("Done").titel, "Show archived pucks", "och lovar kategorin, inte kolumnen");
    eq(by("Done").titel, by("Cancelled").titel,
      "samma mening på bägge — det är en spak, och raderna slutar hävda annat");
  }

  group("facket och kolumnhuvudet stavar arkivet likadant");
  {
    // `archivedMark` has carried the word since it was written — *"Word included, not a
    // bare number"* — and the tray was the one place on the board not speaking it. The
    // two are deliberately one door ("the same repair in a different place"), so a second
    // spelling here would be the door growing a second sign rather than the same one.
    const p = await open("?group=repo");
    const both = await p.evaluate(() => ({
      fack: document.querySelector(".hidden-col .count").textContent,
      huvud: document.querySelector(".col-archived .count").textContent,
    }));
    ok(/^\d+ archived$/.test(both.huvud), `kolumnhuvudets märke: ${both.huvud}`);
    ok(/^\d+ archived$/.test(both.fack), `fackets rad: ${both.fack}`);
    eq(both.fack.replace(/^\d+/, ""), both.huvud.replace(/^\d+/, ""),
      "ett ord, inte två — samma dörr, samma skylt");
  }

  group("göm en kolumn via ⋯");
  {
    const p = await open("?done=1");
    await hideColumn(p, "Later");
    const s = await snapshot(p);
    eq(s.columns.includes("Later"), false, "kolumnen lämnar brädan");
    eq(s.tray, ["Later2"], "den hamnar i facket, med sitt antal");
    eq(s.chips, [], "och får INGET chip — facket äger kolumnen");
  }

  group("gömma en kolumn vräker inte de andra");
  {
    // The column has to be *empty* for this to bite: the old rule dropped every empty
    // column as soon as the query mentioned the grouping's field at all. A first draft
    // of this test used the fixture as-is, where Cancelled has a puck — so it passed
    // against the bug it was written for. The payload is edited here to produce the
    // shape the rule is actually about.
    const noCancelled = (p) => {
      p.items = p.items.filter((i) => i.status !== "cancelled");
      return p;
    };
    const p = await open("?done=1&empty=1", { data: noCancelled });
    eq((await snapshot(p)).columns.includes("Cancelled"), true, "en tom Cancelled ritas när empty=1");
    await hideColumn(p, "Later");
    const s = await snapshot(p);
    eq(s.tray, ["Later2"], "bara den gömda kolumnen hamnar i facket");
    eq(s.columns.includes("Cancelled"), true, "den tomma kolumnen står kvar där den stod");
  }

  group("sortering på status läser tavlan utplattad");
  {
    // Statusstegen sorterade redan något: `childItems()` ordnar en parents delar
    // `status → manuell rank → titel`, "the order you'd work them". Den komparatorn hade
    // bara aldrig nått toppnivån — det här är den, en våning upp, så en lista sorterad på
    // status läser varje grupp precis som brädan skulle läsa den vänster till höger.
    const ordnad = (d) => {
      // Distinkta `order` behövs: fixturens pucker har alla 10, så andra nyckeln föll
      // igenom till titeln och kontrollen hade inte kunnat se skillnad på rank och namn.
      const sätt = (slug, o, st) => { const i = d.items.find((x) => x.slug === slug); i.order = o; if (st) i.status = st; };
      // `a-parent` sist trots att den kommer först alfabetiskt — så raden bevisar att det
      // är rangen som avgör och inte titeln.
      sätt("a-now", 30); sätt("a-now-2", 10); sätt("a-next", 20); sätt("a-parent", 40);
      return d;
    };
    // `sort=status,order` och inte `sort=status`: sedan `sortering-ar-en-kedja` är ordningen
    // en kedja, och det gamla läget `status` *var* den här kedjan skriven som ett ord.
    // Migreringen är att skriva ut den — regeln står kvar, den syns bara nu. (`status` ensam
    // är ett giltigt val och betyder status → titel; att det inte expanderar är vad som gör
    // kedjan `status` skrivbar alls, se `LEGACY_SORT`.)
    const p = await open("?layout=list&group=repo&done=1&sort=status,order", { data: ordnad });
    const rader = await p.evaluate(() => {
      const data = window.__ROADMAP__.items;
      return [...document.querySelectorAll(".list-group")[0].querySelectorAll(".list-row")].map((r) => {
        const it = data.find((i) => i.id === r.getAttribute("data-id"));
        return it.status + ":" + it.slug + ":" + it.order;
      });
    });
    const stege = ["now", "next", "later", "inbox", "done", "cancelled"];
    const iOrdning = rader.every((r, i) =>
      i === 0 || stege.indexOf(rader[i - 1].split(":")[0]) <= stege.indexOf(r.split(":")[0]));
    ok(iOrdning, `statusarna kommer i stegens ordning: ${JSON.stringify(rader)}`);
    // Och inom en status avgör den manuella rangen — inte titeln, inte `updated`. Det är
    // det som gör den till *brädans* ordning och inte bara en gruppering till.
    const nu = rader.filter((r) => r.startsWith("now:"));
    eq(nu, ["now:a-now-2:10", "now:a-now:30", "now:a-parent:40"],
      `inom en status avgör manuell rank: ${JSON.stringify(nu)}`);
  }

  group("en status stegen inte känner hamnar sist, inte först");
  {
    // `DATA.statuses.indexOf` svarar -1 för en status nyttolastens egen lista inte nämner,
    // och -1 sorterar *först* — före `now`. Inte hypotetiskt: repots incheckade snapshot
    // har fem statusar mot den live-tavlans sex, så en avbruten puck hade lett listan.
    const okänd = (d) => {
      d.statuses = ["now", "next", "later", "inbox", "done"];   // stegen utan `cancelled`
      d.items.find((i) => i.slug === "a-now").status = "cancelled";
      return d;
    };
    const p = await open("?layout=list&group=repo&done=1&sort=status", { data: okänd });
    const först = await p.evaluate(() => {
      const data = window.__ROADMAP__.items;
      const r = document.querySelectorAll(".list-group")[0].querySelector(".list-row");
      return data.find((i) => i.id === r.getAttribute("data-id")).status;
    });
    eq(först, "now", `okänd status leder inte listan: första raden är ${först}`);
  }

  group("list-layouten har inget fack");
  {
    const p = await open("?done=1&layout=list&q=-status%3Alater");
    const s = await snapshot(p);
    eq(s.tray, [], "ingen bricka ritas i listan");
    eq(s.chips, ["Not Status: Later"], "så där är chippet det enda som kan säga det");
  }

  group("ett positivt term är omfång, inte gömma");
  {
    const p = await open("?done=1&q=status%3Anow%2Cnext");
    const s = await snapshot(p);
    eq(s.chips, ["Status: Now, Next"], "chippet står kvar — det är vad du bad om");
    eq(s.tray.length > 0, true, "och facket säger vad som föll utanför");
  }

  group("gömd av både term och arkivet");
  {
    const p = await open("?q=-status%3Adone");
    eq((await snapshot(p)).tray, ["Done3 archived", "Cancelled1 archived"], "facket listar den ändå");
    await trayEye(p, "Done");
    const s = await snapshot(p);
    eq(s.columns.includes("Done"), true, "ETT klick räcker — växeln och termen lagas ihop");
    eq(s.query, null, "termen är borta");
  }

  group("arkivet säger var korten tog vägen, även utanför statusgruppering");
  {
    // The gap the tray rule did not cover, and the reason it stood open: the archive
    // takes *columns* under status grouping — where the tray speaks for it — but under
    // any other grouping it takes cards from *inside* the columns, and nothing said so.
    // The chip row cannot: `viewTerms()` holds the switch as `-is:done`, outside
    // `state.query`, which is exactly what makes it invisible there.
    const heads = (p) => p.evaluate(() =>
      [...document.querySelectorAll(".column:not(.hidden-cols) .col-head")].map((h) => ({
        col: h.querySelector("h2").textContent.trim(),
        n: h.querySelector(".count").textContent.trim(),
        held: h.querySelector(".col-archived") ? h.querySelector(".col-archived").textContent.trim() : null,
      })));

    const repo = await open("?group=repo");
    eq(await heads(repo),
      [{ col: "Alpha", n: "5", held: "2 archived" }, { col: "Beta", n: "2", held: "1 archived" }],
      "varje kolumn säger hur många den håller tillbaka");

    // The numbers have to be the ones the toggle would actually reveal — not a count of
    // all done pucks, which would over-promise wherever a query is also narrowing.
    const lifted = await open("?group=repo&done=1");
    eq(await heads(lifted),
      [{ col: "Alpha", n: "7", held: null }, { col: "Beta", n: "3", held: null }, { col: "Landed", n: "1", held: null }],
      "och 5+2 / 2+1 är precis vad växeln ger");

    // Status grouping keeps its silence, and the tray keeps its rows. Stated as an
    // observation, not as proof of a guard: there is no guard, because an archived card
    // under status grouping is always in Done or Cancelled and those columns are already
    // gone. The tray line below is the load-bearing half — it fails if the tray stops
    // answering — while the line above it holds structurally either way.
    const byStatus = await open("");
    eq((await heads(byStatus)).filter((h) => h.held), [], "under statusgruppering säger facket det i stället");
    const trayLabels = (p) => p.evaluate(() =>
      [...document.querySelectorAll(".hidden-col .hidden-label")].map((e) => e.textContent.trim()));
    eq(await trayLabels(byStatus), ["Done", "Cancelled"], "och facket har sina rader");
  }

  group("märket är repareringen, inte bara en etikett");
  {
    // Same affordance as the tray's eye, in the place where the cards are missing. If it
    // only labelled the absence it would be a fourth explanation of one switch; pressing
    // it makes it the same door in a nearer wall.
    const p = await open("?group=repo");
    const before = await p.evaluate(() => document.querySelectorAll(".card").length);
    await p.locator(".col-archived").first().click();
    await p.waitForTimeout(250);
    const after = await p.evaluate(() => ({
      kort: document.querySelectorAll(".card").length,
      kvar: document.querySelectorAll(".col-archived").length,
      url: location.search,
      // Tolkat och inte som sträng: butiken bär också migreringsstämpeln `__v`, och en
      // strängjämförelse hade gjort kontrollen känslig för nyckelordningen i JSON.
      lagrat: JSON.parse(localStorage.getItem("roadmap-display") || "null"),
    }));
    eq(before, 7, "sju kort med arkivet av");
    eq(after.kort, 11, "elva efter ett klick");
    eq(after.kvar, 0, "och inga märken kvar att trycka på");
    eq(after.url, "?group=repo&done=1", "växeln syns i URL:en");
    // Written to the same place the Display menu writes, which is now the *view's*
    // memory rather than one flat key. And written whole: the board arrived with
    // `group=repo` in a link, and pressing the mark adopted it. That is deliberate and it
    // is the line between the two rules — a link you only look at writes nothing, a knob
    // you turn adopts the board you turned it on. Storing just the key that moved would
    // store a board that never existed, since the settings decide each other.
    eq(after.lagrat, { __v: 2, all: { group: "repo", done: "1" } },
      "och skrivs som hela brädan, in i den vy man står i");
  }

  group("listläget var tyst i varje gruppering");
  {
    // Worse than the board, and missed until now: the list has no tray *at all*, so
    // `?layout=list` with the archive off simply had no Done section — in the default
    // grouping — with nothing anywhere saying so.
    const rows = (p) => p.evaluate(() =>
      [...document.querySelectorAll(".list-group")].map((s) => ({
        col: s.querySelector(".lh-label").textContent.trim(),
        n: s.querySelector(".lh-toggle .count") ? s.querySelector(".lh-toggle .count").textContent.trim() : null,
        held: s.querySelector(".col-archived") ? s.querySelector(".col-archived").textContent.trim() : null,
        stub: !!s.querySelector(".lh-stub"),
      })));

    eq(await rows(await open("?layout=list")), [
      { col: "Now", n: "3", held: null, stub: false },
      { col: "Next", n: "2", held: null, stub: false },
      { col: "Later", n: "2", held: null, stub: false },
      { col: "Done", n: null, held: "3 archived", stub: true },
      { col: "Cancelled", n: null, held: "1 archived", stub: true },
    ], "en helt arkiverad grupp kommer tillbaka som en ren rubrik, på sin egen plats");

    eq(await rows(await open("?layout=list&group=repo")), [
      { col: "Alpha", n: "5", held: "2 archived", stub: false },
      { col: "Beta", n: "2", held: "1 archived", stub: false },
      { col: "Landed", n: null, held: "1 archived", stub: true },
    ], "och de två svaren samsas: märke på de som ritas, stubbe på den som tömts");

    // Nothing to say once the toggle is on — the mark is about absence, not a permanent
    // fixture of the head.
    eq((await rows(await open("?layout=list&done=1"))).filter((r) => r.held || r.stub), [],
      "med arkivet på finns varken märke eller stubbe");

    // The stub has to land in its own place, not after everything else — and in the
    // default fixture the archived group is last anyway, so the claim was untested until
    // this case made one that is first. Alpha sorts before Beta and is entirely archived.
    const alphaDone = (d) => {
      d.items.forEach((i) => { if (i.repo === "acme/alpha") i.status = "done"; });
      return d;
    };
    eq(await rows(await open("?layout=list&group=repo", { data: alphaDone })), [
      { col: "Alpha", n: null, held: "8 archived", stub: true },
      { col: "Beta", n: "2", held: "1 archived", stub: false },
      { col: "Landed", n: null, held: "1 archived", stub: true },
    ], "en tömd grupp står på sin plats, inte sist");

    // Only a group the archive actually holds something back from becomes a stub. The
    // key list under status grouping is fixed, so a status with nothing archived in it
    // was still synthesised into a heading with `archivedMark(undefined)` under it —
    // "Cancelled · undefined archived", pointing at nothing and offering an eye that
    // would redraw the same page. Reported by Codex; the filter existed one line above
    // and the map then walked the unfiltered list anyway.
    // Beta has a `done` puck and no `cancelled` one, so scoping to it leaves Cancelled
    // with nothing archived in it — and the key list under status grouping is fixed, so
    // the key is still there to be synthesised from. Measured on the live demo first
    // (`?layout=list&q=repo:aurora` drew `Cancelled · 0 archived`), then reproduced here.
    const grupper = await rows(await open("?layout=list&q=" + encodeURIComponent("repo:acme/beta")));
    eq(grupper.filter((r) => r.stub && !/^[1-9]/.test(String(r.held))), [],
      `ingen stubbe utan något arkiverat att hämta tillbaka: ${JSON.stringify(grupper)}`);
  }

  group("stubben ser inte ut som en kontroll, och står på linje");
  {
    // The stub wore `.lh-toggle` and tried to correct it from further up the file — a
    // fight it loses on source order, so `cursor: default` and its padding both sat
    // above the rule they were correcting and neither ever applied. It kept the pointer,
    // took the full hover background, and sat 24px left of every real heading, while the
    // comment above it claimed alignment. Reported by Codex; three dead declarations in
    // one place, and nothing measured any of them.
    //
    // Measured against a real heading rather than against the sum in the stylesheet. The
    // first version of this fix copied 13px out of `.lh-caret` and landed 3px short,
    // because `.icn` was overriding it to 16px — so the number in the rule and the number
    // on the page were two different things. They agree again now that the caret rule is
    // qualified, and this assertion is what would say so if they ever part company.
    const p = await open("?layout=list");
    const geom = await p.evaluate(() => {
      const q = (sel) => document.querySelector(sel);
      const x = (el) => Math.round(el.getBoundingClientRect().x);
      return {
        toggleLabel: x(q("button.lh-toggle .lh-label")),
        stubLabel: x(q(".lh-stub .lh-label")),
        stubCursor: getComputedStyle(q(".lh-stub")).cursor,
        stubTag: q(".lh-stub").tagName,
      };
    });
    eq(geom.stubLabel, geom.toggleLabel, `stubbens etikett står på samma linje som en riktig rubriks (${geom.stubLabel} vs ${geom.toggleLabel})`);
    eq(geom.stubCursor, "default", "och den bjuder inte in till ett klick");
    eq(geom.stubTag, "SPAN", "för den är ingen kontroll");

    // The hover state is the other half of the promise: a background that lights up says
    // "press me" as loudly as the cursor does.
    const bgFöre = await p.evaluate(() => getComputedStyle(document.querySelector(".lh-stub")).backgroundColor);
    await p.locator(".lh-stub").first().hover();
    await p.waitForTimeout(250);
    const bgEfter = await p.evaluate(() => getComputedStyle(document.querySelector(".lh-stub")).backgroundColor);
    eq(bgEfter, bgFöre, `och den tänds inte under pekaren (${bgFöre} → ${bgEfter})`);
  }

  group("märket fäller ut gruppen det lovar att fylla");
  {
    // In the list a collapsed group still gets the mark — it is short of those cards
    // whether or not it is open. Pressing it lifted the archive and left the group in
    // `state.collapsed`, so the cards it named came back into a section that was still
    // shut: a control whose label is "Show 3 archived pucks in this column" and which
    // visibly shows nothing. Reported by Codex.
    const p = await open("?layout=list&group=repo&collapsed=" + encodeURIComponent("acme/alpha"));
    const före = await p.evaluate(() => ({
      shut: !!document.querySelector(".list-group.shut"),
      märke: !!document.querySelector(".list-group.shut .col-archived"),
      kort: document.querySelectorAll(".list-group .list-row").length,
    }));
    eq(före.shut, true, "gruppen är ihopfälld");
    eq(före.märke, true, "och bär ändå märket — den saknar korten oavsett");

    await p.locator(".list-group.shut .col-archived").click();
    await p.waitForTimeout(400);
    const efter = await p.evaluate(() => ({
      shutKvar: !!document.querySelector(".list-group.shut"),
      kort: document.querySelectorAll(".list-group .list-row").length,
      url: location.search,
    }));
    eq(efter.shutKvar, false, "efter klicket är den utfälld");
    ok(efter.kort > före.kort, `och korten syns: ${före.kort} → ${efter.kort}`);
    ok(!/collapsed=/.test(efter.url), `och URL:en har släppt vecket: ${efter.url}`);
  }
}
