// Varje grupperings löfte: de synliga puckarna delas upp. Varje puck som filtret släpper
// igenom står i exakt en kolumn — ingen försvinner, ingen ritas två gånger — vilken
// gruppering, layout, vy och arkivinställning det än är.
//
// Det här mättes för hand i septembergranskningen (etapp #9), där CI då saknade webbläsare.
// Nu finns en, och frågan ställs till renderarna själva i stället för till en kopia av
// `groupsOf`: tavlans egen räknare (`viewCount`, som är `visible.length`) mot de kort och
// rader som faktiskt ritades. En gruppering som tappar en puck ritar färre än den räknar;
// en som ritar en puck i två kolumner ritar samma id två gånger.
import { group, eq, ok } from "./assert.mjs";

// Värden som en riktig skörd kan bära och som en uppslagstabell med prototyp, en
// strängjämförelse eller ett tomt fält skulle snubbla på. Agenten heter som något varje
// objekt ärver; ett mål ligger i en månad ingen annan puck har; en förälder pekar ut en
// puck som filtret kan ta bort.
const udda = (d) => {
  const by = (s) => d.items.find((i) => i.slug === s);
  by("a-now").agent = "constructor";
  by("a-next").agent = "__proto__";
  by("a-later").target = "2027-01-15";
  by("b-later").priority = "urgent";
  by("a-inbox").parent = "acme/alpha#a-parent";
  by("a-inbox").parentRef = "alpha/a-parent";
  by("a-parent").children = by("a-parent").children.concat(["alpha/a-inbox"]);
  return d;
};

const VIEWS = ["all", "ready", "inbox", "parents", "standalone", "attention"];
const GROUPS = ["none", "status", "agent", "repo", "target", "parent", "priority"];

// Vad som är ritat: korten och raderna, plus de rubriker som *är* en puck. Under
// grupperingen efter förälder blir en synlig rotförälder sitt eget träds rubrik i stället
// för en rad i `No parent` (`liftRoots`), så den räknas som ritad där — men bara om den
// finns bland de synliga: en förälder som filtret tog bort får också en rubrik, som
// sammanhang för delarna, och den är inte en av de synliga.
const rita = () => {
  const rader = [...document.querySelectorAll("#board [data-id]")].map((e) => e.getAttribute("data-id"));
  const rubriker = [...document.querySelectorAll("#board [data-fold]")].map((e) => e.getAttribute("data-fold"));
  return { rader, rubriker, räknat: Number((document.getElementById("viewCount") || {}).textContent || "NaN") };
};

export async function run({ open, origin }) {
  group("varje synlig puck ritas i exakt en kolumn");
  {
    const p = await open("", { data: udda });
    const fel = [];
    let prövade = 0;
    for (const view of VIEWS) {
      for (const done of [false, true]) {
        const bas = new URLSearchParams();
        if (view !== "all") bas.set("view", view);
        if (done) bas.set("done", "1");
        // Baslinjen: ingen gruppering, som lista — en rad per synlig puck och inget annat.
        // Det är vad varje gruppering ska dela upp, och den mäts själv mot tavlans räknare.
        const ingen = new URLSearchParams(bas); ingen.set("group", "none"); ingen.set("layout", "list");
        await p.goto(origin + "/index.html?" + ingen.toString());
        await p.waitForSelector(".board", { state: "attached" });
        const b = await p.evaluate(rita);
        const synliga = new Set(b.rader);
        if (synliga.size !== b.räknat || b.rader.length !== synliga.size) {
          fel.push(`${ingen}: räknade ${b.räknat}, ritade ${b.rader.length} rader, ${synliga.size} olika`);
        }
        for (const g of GROUPS) {
          for (const layout of ["board", "list"]) {
            const q = new URLSearchParams(bas);
            q.set("group", g);
            if (layout === "list") q.set("layout", "list");
            await p.goto(origin + "/index.html?" + q.toString());
            await p.waitForSelector(".board", { state: "attached" });
            const m = await p.evaluate(rita);
            prövade++;
            const ritade = m.rader.concat(m.rubriker.filter((id) => synliga.has(id)));
            const två = ritade.filter((id, i) => ritade.indexOf(id) !== i);
            const borta = [...synliga].filter((id) => !ritade.includes(id));
            const främmande = m.rader.filter((id) => !synliga.has(id));
            if (två.length || borta.length || främmande.length || m.räknat !== synliga.size) {
              fel.push(`${q}: ` + [
                borta.length && "saknas " + borta.join(" "),
                två.length && "två gånger " + två.join(" "),
                främmande.length && "inte synlig men ritad " + främmande.join(" "),
                m.räknat !== synliga.size && `räknade ${m.räknat} av ${synliga.size}`,
              ].filter(Boolean).join("; "));
            }
          }
        }
      }
    }
    ok(prövade === VIEWS.length * 2 * GROUPS.length * 2, `alla ${prövade} kombinationer prövades`);
    eq(fel, [], "ingen kombination tappar, dubblerar eller lägger till en puck");
    await open.closeAll();
  }

  group("i en kolumn som inte är en status läses status före plats");
  {
    // `order:` är platsen inom en statuskolumn. Grupperat efter agent med arkivet på stod
    // en klar puck med plats 5 överst i agentens kö, före arbetet som pågår — en plats som
    // aldrig betydde något över statusgränsen. Samma kö på puckens egen sida läses status
    // först (`childItems`), så två ytor gav två ordningar.
    const kö = (d) => {
      const by = (s) => d.items.find((i) => i.slug === s);
      Object.assign(by("a-done"), { agent: "design", order: 5 });
      Object.assign(by("a-later"), { agent: "design", order: 10 });
      Object.assign(by("a-now"), { agent: "design", order: 20 });
      return d;
    };
    for (const layout of ["board", "list"]) {
      const p = await open("?group=agent&done=1" + (layout === "list" ? "&layout=list" : ""), { data: kö });
      const ordning = await p.evaluate(() => {
        const kolumn = [...document.querySelectorAll("#board .column, #board .list-group")]
          .find((c) => /design/i.test((c.querySelector("h2, .col-head") || c).textContent));
        return kolumn ? [...kolumn.querySelectorAll("[data-id]")].map((e) => e.getAttribute("data-id")) : null;
      });
      eq(ordning, ["alpha/a-now", "alpha/a-later", "alpha/a-done"], `${layout}: now, later, done — inte plats 5, 10, 20`);
      await open.closeAll();
    }
  }

  group("inkorgen behåller både nyast först och en vald ordning");
  {
    // Inkorgen har en statuskolumn och ritas därför grupperad efter repo. När repo började
    // föreslå status före plats föll pucker utan plats igenom till titeln — inkorgen blev
    // alfabetisk i stället för senast ändrad först.
    const inkorg = (d) => {
      const ny = (slug, title, updated) => Object.assign(structuredClone(d.items.find((i) => i.slug === "a-inbox")),
        { id: "alpha/" + slug, slug, title, updated, order: null, sourcePath: "roadmap/" + slug + ".md" });
      d.items = d.items.filter((i) => i.status !== "inbox")
        .concat([ny("i-zeta", "Zeta", "2026-12-20"), ny("i-alpha", "Alpha", "2026-12-01"), ny("i-mid", "Mid", "2026-11-01")]);
      d.total = d.items.length;
      return d;
    };
    const p = await open("?view=inbox&layout=list", { data: inkorg });
    eq(await p.evaluate(() => [...document.querySelectorAll("#board [data-id]")].map((e) => e.textContent.match(/Zeta|Alpha|Mid/)[0])),
      ["Zeta", "Alpha", "Mid"], "senast ändrad först bland de orangade, inte i bokstavsordning");
    // …och en ordning man väljer där står kvar i länken. Länken jämförde valet med vad
    // *status* föreslår, fast det är repo som ritas, och strök det som om det vore förslaget.
    await p.goto(p.url().replace(/\?.*$/, "") + "?view=inbox&layout=list&sort=order,updated");
    await p.waitForSelector(".board", { state: "attached" });
    await p.waitForTimeout(200);
    ok(/[?&]sort=order(%2C|,)updated/.test(await p.evaluate(() => location.search)),
      `en vald ordning i inkorgen står kvar i länken: ${await p.evaluate(() => location.search)}`);
    await open.closeAll();
  }
}
