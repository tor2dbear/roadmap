// The board's write path, measured at the commit: what each edit actually sends to
// GitHub, given what the file says *now*. The board shows a harvest that can be an hour
// old, and every finding here was a write computed from that copy instead of the file.
import { githubStub } from "./fixture.mjs";
import { group, eq, ok } from "./assert.mjs";

const trigger = (page, text) => page.locator(".prop-trigger", { hasText: text });

// Add one label through the board's own picker, waiting on the surface rather than on
// a time — a loaded machine made fixed waits miss the field.
//
// Escape only while the picker is still open: with no surface open, Escape closes the puck
// page itself, and on a slow runner a refresh can close the picker first — the next click
// then waited thirty seconds for a button on a page that was no longer shown.
async function addLabel(p, tag) {
  await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
  await p.locator(".issue-editbtn:visible", { hasText: /^Edit$/ }).first().click();
  await p.waitForSelector(".token-input", { state: "visible" });
  await p.locator(".token-input").fill(tag);
  await p.keyboard.press("Enter");
  // The picker is multi-select and writes when it closes. Closed by a click outside it,
  // which closes whichever surface is open, inside the page and only while one is. Not
  // Escape, which reaches the page and closes the puck when a re-render took the picker
  // first; not its own button, which a re-render replaces between finding and clicking it.
  // A surface starts listening for outside clicks a tick after it opens (so the click that
  // opened it does not close it), and under load that tick can come after this one: the
  // click is repeated until the picker is gone.
  for (let i = 0; i < 50 && (await p.locator(".token-input").count()); i++) {
    await p.evaluate(() => {
      if (!document.querySelector(".pick-find")) return;
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await p.waitForTimeout(100);
  }
  await p.waitForSelector(".token-input", { state: "detached" });
}
// Wait until the stub has seen `n` requests to a file, or give up after `ms`.
async function untilFileRequests(gh, n, ms = 15000) {
  const end = Date.now() + ms;
  while (gh.log.filter((l) => l.includes("/contents/")).length < n && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 50));
  }
}

export async function run({ open }) {
  group("en etikett läggs till i filens lista, inte i tavlans");
  {
    // The board shows [ui]; since the harvest an agent committed `api`. Adding `ny`
    // wrote [ui, ny] and deleted `api` without a word.
    const gh = githubStub({ extra: "tags: [ui, api]\n" });
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await addLabel(p, "ny");
    await untilFileRequests(gh, 2);
    eq(gh.writes.length, 1, "en commit");
    const tags = ((gh.writes[0] || {}).content || "").split("\n").find((l) => l.startsWith("tags:"));
    eq(tags, "tags: [ui, api, ny]", "etiketten som kom till efter skörden står kvar");
    await open.closeAll();
  }

  group("brödtexten skrivs bara över om filen säger det editorn öppnades med");
  {
    // The editor opens on the harvest's body. Saving it over a body an agent rewrote
    // since threw that text away.
    const gh = githubStub({ body: "Agentens nya research." });
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    await p.locator(".body-editor").fill("Min text.");
    await p.locator(".body-edit-actions .primary").click();
    await untilFileRequests(gh, 1);
    await p.waitForFunction(() => /✗/.test((document.querySelector(".toast") || {}).textContent || ""), null, { timeout: 10000 }).catch(() => {});
    eq(gh.writes.length, 0, "ingenting skrivs när filen har ändrats sedan");
    const sagt = await p.evaluate(() => document.querySelector(".toast") && document.querySelector(".toast").textContent);
    ok(/changed/.test(sagt || ""), `och det sägs: ${sagt}`);
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    eq(await p.locator(".body-editor").inputValue(), "Min text.", "och texten finns kvar nästa gång editorn öppnas");
    await open.closeAll();
  }

  group("en fil som inte längre finns gör inte repot skrivskyddat");
  {
    // A 404 on the read is the file having moved since the harvest. It used to say
    // "No write access" and take every edit control away from the whole repo.
    const gh = githubStub({ missing: true });
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    const före = await trigger(p, /^Set parent$/).count();
    await addLabel(p, "ny");
    await untilFileRequests(gh, 1);
    await p.waitForFunction(() => /✗/.test((document.querySelector(".toast") || {}).textContent || ""), null, { timeout: 10000 }).catch(() => {});
    const sagt = await p.evaluate(() => document.querySelector(".toast") && document.querySelector(".toast").textContent);
    ok(/no longer/.test(sagt || "") && !/write access/.test(sagt || ""), `felet säger vad som hände: ${sagt}`);
    eq(await trigger(p, /^Set parent$/).count(), före, "och redigeringen finns kvar");
    await open.closeAll();
  }

  group("två snabba ändringar på samma puck väntar på varandra");
  {
    // Both used to read the same sha; the second was refused. Chained, the second reads
    // after the first has written.
    const gh = githubStub({ delay: 700 });
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await p.evaluate(() => { window.__writeLogStart = Date.now(); });
    // The second edit is made once the first write has *started* (its read is in the
    // stub's log) and while it is still on its way — 700 ms a request.
    await addLabel(p, "ett");
    await untilFileRequests(gh, 1);
    await addLabel(p, "två");
    await untilFileRequests(gh, 4);
    const filer = gh.log.filter((l) => l.includes("/contents/"));
    eq(filer.length, 4, `två läsningar och två skrivningar: ${JSON.stringify(filer)}`);
    eq(filer.map((l) => l.split(" ")[0]), ["GET", "PUT", "GET", "PUT"], "den andra läser först när den första har skrivit");
    await open.closeAll();
  }

  group("två ändringar som båda misslyckas lämnar det som står i filen");
  {
    // Each rollback restored the value its own edit began from, so the second failure
    // restored the first edit's value — which never reached the file either.
    const gh = githubStub({ failWrites: true, delay: 500 });
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await addLabel(p, "ett");
    await untilFileRequests(gh, 1);
    await addLabel(p, "två");
    await untilFileRequests(gh, 4);
    await p.waitForTimeout(700);
    eq(await p.evaluate(() => window.__ROADMAP__.items.find((i) => i.slug === "a-now").tags), ["ui"],
      "etiketterna är filens, inte den första misslyckade ändringens");
    await open.closeAll();
  }

  group("en sparad etikett river inte en brödtext man skriver i");
  {
    // A label save that comes back with a longer list (the file had more) re-rendered
    // the open puck, and the body editor with the text in it went with it.
    const gh = githubStub({ extra: "tags: [ui, api]\n", delay: 600 });
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await addLabel(p, "ny");
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    await p.locator(".body-editor").fill("Halvskriven text");
    await untilFileRequests(gh, 2);
    await p.waitForTimeout(500);
    eq(await p.locator(".body-editor").count(), 1, "editorn står kvar");
    eq(await p.locator(".body-editor").inputValue(), "Halvskriven text", "med texten i");
    await open.closeAll();
  }

  group("en text som inte kunde sparas vet vad den skrevs mot");
  {
    // After a refused save the board shows the file's new text, and the editor brings
    // the user's text back with a note: saving now replaces the new text, on purpose.
    // Before, the restored text was checked against whatever the board held, which could
    // be the agent's newer body, so the replacement went through without a word.
    const gh = githubStub({ body: "Agentens nya research." });
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    await p.locator(".body-editor").fill("Min text.");
    await p.locator(".body-edit-actions .primary").click();
    await untilFileRequests(gh, 1);
    await p.waitForTimeout(400);
    eq(gh.writes.length, 0, "den första sparningen vägras");
    ok(/Agentens nya research/.test(await p.locator(".detail-content").innerText()), "och tavlan visar nu filens text");
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    eq(await p.locator(".body-editor").inputValue(), "Min text.", "användarens text är tillbaka");
    ok(/changed since you wrote it/.test(await p.locator(".body-edit-note").innerText()), "med en rad som säger vad Spara gör nu");
    await p.locator(".body-edit-actions .primary").click();
    await untilFileRequests(gh, 3);
    await p.waitForTimeout(300);
    eq(gh.writes.length, 1, "och sparar man ändå, med det framför sig, går det igenom");
    await open.closeAll();
  }

  group("en misslyckad ändring lämnar `updated` som filen har det");
  {
    // `updated` belongs to the puck, not to a field. A label edit that failed after a body
    // save had landed put back the date the label field first saw — the harvest's —
    // though the file had just been bumped by the body.
    const idag = new Date().toISOString().slice(0, 10);
    const gh = githubStub({ failIf: (m) => /labels/.test(m) });
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    const updated = () => p.evaluate(() => window.__ROADMAP__.items.find((i) => i.slug === "a-now").updated);
    await addLabel(p, "ett");
    await untilFileRequests(gh, 2);
    await p.waitForTimeout(300);
    const harvest = await updated();
    ok(harvest !== idag, `den första misslyckade etiketten lämnar skördens datum: ${harvest}`);
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    await p.locator(".body-editor").fill("Body");
    await p.locator(".body-edit-actions .primary").click();
    await untilFileRequests(gh, 4);
    await p.waitForTimeout(300);
    await addLabel(p, "två");
    await untilFileRequests(gh, 6);
    await p.waitForTimeout(300);
    eq(await updated(), idag, "men efter en brödtext som landade är det dagens datum, också när nästa etikett faller");
    await open.closeAll();
  }

  group("demots första brödtextändring sparas");
  {
    // The demo's stand-in for GitHub built a puck's file on its first read, from the
    // board's item — which a body save had already set to the new text. The conflict
    // check then saw the "file" already changed and refused the demo's very first save.
    const demo = (d) => { d.config = Object.assign({}, d.config, { demo: true }); return d; };
    const p = await open("#alpha/a-now", { data: demo });
    await p.locator(".body-edit").click();
    await p.waitForSelector(".body-editor");
    await p.locator(".body-editor").fill("Ny text i demot.");
    await p.locator(".body-edit-actions .primary").click();
    await p.waitForFunction(() => /✓|✗/.test((document.querySelector(".toast") || {}).textContent || ""), null, { timeout: 10000 }).catch(() => {});
    const sagt = await p.evaluate(() => (document.querySelector(".toast") || {}).textContent || "");
    ok(/✓/.test(sagt) && !/changed/.test(sagt), `sparad, ingen konflikt: ${sagt}`);
    await open.closeAll();
  }

  group("en ny puck hamnar där harvestern letar");
  {
    // The directory used to be guessed from the repo's first puck. A folder puck first
    // gave `roadmap/<its-slug>/`, and the new file landed where nothing reads it.
    const createFirstMember = async (data) => {
      const gh = githubStub();
      const p = await open("#alpha/a-parent", { token: true, github: gh.handler, data });
      await trigger(p, "Add puck").click();
      await p.waitForSelector(".pick-find input");
      await p.locator(".pick-find input").fill("Helt ny puck");
      await p.waitForSelector(".pick-create");
      await p.locator(".pick-create").click();
      await untilFileRequests(gh, 1);
      await p.waitForTimeout(300);
      const order = await p.evaluate(() => (window.__ROADMAP__.items.find((i) => i.slug === "helt-ny-puck") || {}).order);
      await open.closeAll();
      return { write: gh.writes.find((w) => /helt-ny-puck/.test(w.path)) || {}, order };
    };
    const mappFörst = (d) => {
      const alpha = d.items.filter((i) => i.repo === "acme/alpha");
      alpha.forEach((i) => { i.sourcePath = "roadmap/" + i.slug + "/README.md"; i.sourceUrl = "https://github.com/acme/alpha/blob/main/" + i.sourcePath; });
      return d;
    };
    const a = await createFirstMember(mappFörst);
    eq(a.write.path, "acme/alpha:roadmap/helt-ny-puck.md", "en mapp-puck först flyttar inte nya puckar in i sin egen mapp");
    eq(a.order, null, "och den nya pucken har ingen påhittad ordning");

    // The source's own directory and branch, carried in the payload, win over any guess.
    const konfigurerad = (d) => {
      d.sources.find((s) => s.repo === "acme/alpha").path = "plans";
      d.sources.find((s) => s.repo === "acme/alpha").branch = "release/v2";
      return d;
    };
    const b = await createFirstMember(konfigurerad);
    eq([b.write.path, b.write.branch], ["acme/alpha:plans/helt-ny-puck.md", "release/v2"], "källans egen mapp och gren");

    // A checklist source's `path` is the one file it reads, not a directory: listed first
    // for the same repo, it must not send the new puck to `ROADMAP.md/<slug>.md`.
    const checklistFörst = (d) => {
      d.sources.unshift({ repo: "acme/alpha", name: "Alpha", adapter: "checklist", path: "ROADMAP.md", branch: "main" });
      return d;
    };
    const c = await createFirstMember(checklistFörst);
    eq(c.write.path, "acme/alpha:roadmap/helt-ny-puck.md", "en checklist-källas fil blir ingen mapp");
  }

  group("en gren med snedstreck läses hel");
  {
    // `…/blob/release/v2/roadmap/x.md` was read as branch `release`.
    const gh = githubStub();
    const gren = (d) => {
      // The repo's source says `main`: the same repo can be listed again on another
      // branch, so the puck's own URL is what says where it lives.
      d.sources.find((s) => s.repo === "acme/alpha").branch = "main";
      const it = d.items.find((i) => i.slug === "a-now");
      it.sourceUrl = "https://github.com/acme/alpha/blob/release/v2/" + it.sourcePath;
      return d;
    };
    const p = await open("#alpha/a-now", { token: true, github: gh.handler, data: gren });
    await addLabel(p, "ny");
    await untilFileRequests(gh, 2);
    const läst = gh.log.find((l) => l.startsWith("GET") && l.includes("/contents/")) || "";
    ok(/ref=release%2Fv2$/.test(läst), `läser från hela grenen: ${läst}`);
    eq((gh.writes[0] || {}).branch, "release/v2", "och skriver till den");
    await open.closeAll();
  }

  group("ett 422 vid skapande säger vad GitHub sa");
  {
    // Every 422 read "already exists". GitHub uses it for a file that is there (it
    // asks for a sha) and for other refusals — a protected branch among them.
    const fel = async (message) => {
      const gh = githubStub({ createReply: { status: 422, message } });
      const p = await open("#alpha/a-parent", { token: true, github: gh.handler });
      await trigger(p, "Add puck").click();
      await p.waitForSelector(".pick-find input");
      await p.locator(".pick-find input").fill("Ännu en puck");
      await p.waitForSelector(".pick-create");
      await p.locator(".pick-create").click();
      await p.waitForFunction(() => /✗/.test((document.querySelector(".toast") || {}).textContent || ""), null, { timeout: 10000 }).catch(() => {});
      const sagt = await p.evaluate(() => (document.querySelector(".toast") || {}).textContent || "");
      await open.closeAll();
      return sagt;
    };
    ok(/already exists/.test(await fel("Invalid request.\n\n\"sha\" wasn't supplied.")), "en fil som finns: already exists");
    const skyddad = await fel("Protected branch update failed");
    ok(/Protected branch/.test(skyddad) && !/already exists/.test(skyddad), `en skyddad gren säger det: ${skyddad}`);
  }

  group("en ändring härleder om det skörden härleder");
  {
    // A status edit re-derived the parent's rollup and nothing else: the puck it blocked
    // stayed blocked, and its own flags kept describing the status it had left.
    const gh = githubStub();
    const data = (d) => {
      const nu = d.items.find((i) => i.slug === "a-now");
      Object.assign(nu, { issue: 5, issueState: "closed", target: "2020-01-01", signals: [{ type: "issue-closed" }, { type: "target-passed" }] });
      const nästa = d.items.find((i) => i.slug === "a-next");
      Object.assign(nästa, { depends: ["a-now"], blockedBy: ["alpha/a-now"] });
      nu.blocks = ["alpha/a-next"];
      return d;
    };
    const p = await open("#alpha/a-now", { token: true, github: gh.handler, data });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.locator(".pick-chip:has(.status-pill):visible").first().click();
    await p.locator(".pick-mi:has(.status-done):visible").first().click();
    await untilFileRequests(gh, 2);
    const läge = await p.evaluate(() => {
      const by = (s) => window.__ROADMAP__.items.find((i) => i.slug === s);
      return { blockedBy: by("a-next").blockedBy, flaggor: by("a-now").signals.map((g) => g.type) };
    });
    eq(läge.blockedBy, [], "en blockerare som blir klar släpper den den blockerade");
    eq(läge.flaggor, [], "och dess egna issue- och målflaggor går med den gamla statusen");
    await open.closeAll();
  }

  group("en borttagen puck lämnar inga pekare efter sig");
  {
    // Deleting a parent left its children pointing at it and the total counting it, and a
    // puck that depended on it read as ready rather than as naming something gone.
    const gh = githubStub();
    const data = (d) => {
      const nästa = d.items.find((i) => i.slug === "a-next");
      Object.assign(nästa, { depends: ["a-parent"], blockedBy: ["alpha/a-parent"] });
      d.items.find((i) => i.slug === "a-parent").blocks = ["alpha/a-next"];
      return d;
    };
    const p = await open("#alpha/a-parent", { token: true, github: gh.handler, data });
    const före = await p.evaluate(() => window.__ROADMAP__.total);
    p.on("dialog", (dlg) => dlg.accept());
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.locator("[aria-label='More actions']:visible").first().click();
    await p.locator(":is(button, [role=menuitem], li):visible", { hasText: /^Delete/ }).last().click();
    await untilFileRequests(gh, 2);
    await p.waitForTimeout(300);
    const läge = await p.evaluate(() => {
      const by = (s) => window.__ROADMAP__.items.find((i) => i.slug === s);
      const barn = by("b-member");
      return { total: window.__ROADMAP__.total, parentRef: barn.parentRef, barnflaggor: barn.signals.map((g) => g.type),
        saknas: by("a-next").missingDepends, blockedBy: by("a-next").blockedBy };
    });
    eq(läge.total, före - 1, "totalen räknar inte den borttagna");
    eq([läge.parentRef, läge.barnflaggor], [null, ["parent-missing"]], "barnet pekar inte på den och säger att föräldern saknas");
    eq([läge.saknas, läge.blockedBy], [["a-parent"], ["a-parent"]], "den som berodde på den väntar på något som inte finns");
    await open.closeAll();
  }

  group("ett issue som skapas men inte länkas lämnar inga falska flaggor");
  {
    // Creating the issue set `issueState` before the link edit recorded the old pair, so a
    // failed link rolled back to no issue *with* the new issue's state — and a done puck
    // was flagged as having an open issue it does not have.
    const gh = githubStub({ issue: 42, failIf: (m) => /issue/.test(m) });
    const p = await open("#alpha/a-done", { token: true, github: gh.handler });
    p.on("dialog", (dlg) => dlg.accept()); // "Create a GitHub issue …?"
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.locator("button:visible", { hasText: /^Link issue$/ }).first().click();
    await p.locator(":is(button, .row):visible", { hasText: /New issue in/ }).first().click();
    await untilFileRequests(gh, 2);
    await p.waitForTimeout(300);
    const läge = await p.evaluate(() => {
      const it = window.__ROADMAP__.items.find((i) => i.slug === "a-done");
      return { issue: it.issue, state: it.issueState, flaggor: it.signals.map((g) => g.type) };
    });
    ok(gh.log.some((l) => /^POST .*\/issues$/.test(l)) && gh.writes.some((w) => /issue #42/.test(w.message)),
      `issuet skapades och länken försökte skrivas: ${JSON.stringify(gh.log)}`);
    eq(läge, { issue: null, state: null, flaggor: [] }, "länken rullas tillbaka hel, och ingen flagga påstår något om den");
    // The issue exists on GitHub either way. Rolling back said only why the write failed,
    // and left an issue nobody had been told about.
    await p.waitForFunction(() => /#42/.test((document.querySelector(".toast") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => {});
    const sagt = await p.evaluate(() => (document.querySelector(".toast") || {}).textContent || "");
    ok(/#42/.test(sagt) && /not linked/.test(sagt), `och säger att #42 finns men inte är länkat: ${sagt}`);
    await open.closeAll();
  }

  group("ett nytt issue-nummer ärver inte det gamlas tillstånd, och sidopanelen räknar om");
  {
    // Linking another number kept the old issue's `closed`, so `issue-closed` followed it.
    // And the sidebar counts flagged pucks: an edit that cleared the only flag left
    // "Needs attention 1" standing over an empty view.
    const gh = githubStub();
    const data = (d) => {
      const nu = d.items.find((i) => i.slug === "a-now");
      Object.assign(nu, { issue: 5, issueState: "closed", updated: new Date().toISOString().slice(0, 10), signals: [{ type: "issue-closed" }] });
      return d;
    };
    const p = await open("#alpha/a-now", { token: true, github: gh.handler, data });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    const räknat = () => p.evaluate(() => {
      const rad = [...document.querySelectorAll(".focusbtn")].find((b) => /attention/i.test(b.textContent));
      return rad && !rad.hidden && rad.offsetParent ? rad.textContent.replace(/\D+/g, "") : "0";
    });
    eq(await räknat(), "1", "en flaggad puck räknas först");
    await p.locator(".issue-link ~ .issue-editbtn:visible").first().click();
    await p.waitForSelector(".fp-search", { state: "visible" });
    await p.locator(".fp-search").fill("7");
    await p.keyboard.press("Enter");
    await untilFileRequests(gh, 2);
    await p.waitForTimeout(300);
    const flaggor = await p.evaluate(() => window.__ROADMAP__.items.find((i) => i.slug === "a-now").signals.map((g) => g.type));
    eq(flaggor, [], "issue #7:s tillstånd är okänt tills skörden, inte #5:s");
    eq(await räknat(), "0", "och sidopanelen räknar inte längre den");
    await open.closeAll();
  }

  group("att ta bort den ena av två filer med samma slug tar inte bort pucken");
  {
    // `foo.md` and `foo/README.md`: deleting the flat file is what `slug-duplicate` asks
    // for, and the folder becomes the puck at the next harvest. The board treated it as
    // gone — children orphaned, dependants pointed at nothing, one less in the total.
    const gh = githubStub();
    const data = (d) => {
      const f = d.items.find((i) => i.slug === "a-parent");
      // On a branch of its own: the folder file that takes over lives there too.
      d.sources.find((s) => s.repo === "acme/alpha").branch = "main";
      f.sourceUrl = "https://github.com/acme/alpha/blob/release/v2/roadmap/a-parent.md";
      Object.assign(f, { shadowed: ["roadmap/a-parent/README.md"], signals: [{ type: "slug-duplicate" }],
        updated: new Date().toISOString().slice(0, 10) }); // fresh: no `stale` to muddy the flags
      return d;
    };
    const p = await open("#alpha/a-parent", { token: true, github: gh.handler, data });
    const före = await p.evaluate(() => window.__ROADMAP__.total);
    p.on("dialog", (dlg) => dlg.accept());
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.locator("[aria-label='More actions']:visible").first().click();
    await p.locator(":is(button, [role=menuitem], li):visible", { hasText: /^Delete/ }).last().click();
    await untilFileRequests(gh, 2);
    await p.waitForTimeout(500);
    const läge = await p.evaluate(() => {
      const by = (s) => window.__ROADMAP__.items.find((i) => i.slug === s);
      const f = by("a-parent");
      return { total: window.__ROADMAP__.total, kvar: !!f, path: f && f.sourcePath, url: f && f.sourceUrl, flaggor: f && f.signals.map((g) => g.type),

        barn: by("b-member").parentRef };
    });
    eq(läge, { total: före, kvar: true, path: "roadmap/a-parent/README.md",
      url: "https://github.com/acme/alpha/blob/release/v2/roadmap/a-parent/README.md", flaggor: [], barn: "alpha/a-parent" },
      "mappen tar över, och inget som pekade på pucken tappar den");
    // What the board shows is the deleted file until the harvest reads the one left, so
    // nothing may be edited from it: an edit would carry the deleted file's values over.
    await p.goto(p.url().replace(/#.*$/, "") + "#alpha/a-parent");
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    eq(await p.locator(".body-edit:visible, .pick-chip.editable:has(.status-pill):visible").count(), 0,
      "och den går inte att redigera förrän skörden läst filen som finns kvar");
    await open.closeAll();
  }

  group("en ändring i kö skrivs inte till filen som tar över");
  {
    // writePuckNow reads the puck's path when it starts. A delete that finished while a
    // second label edit waited behind the first moved the path to the surviving folder
    // file, and the queued edit — made on the deleted file — was written there.
    // A label commit takes two seconds; everything else answers at once. The delete is done
    // long before the first label lands, and the second label's write starts after it.
    const gh = githubStub({ delay: (req) => (req.method() === "PUT" ? 2000 : 50) });
    const data = (d) => {
      Object.assign(d.items.find((i) => i.slug === "a-parent"), { tags: ["ui"], shadowed: ["roadmap/a-parent/README.md"], signals: [{ type: "slug-duplicate" }] });
      return d;
    };
    const p = await open("#alpha/a-parent", { token: true, github: gh.handler, data });
    p.on("dialog", (dlg) => dlg.accept());
    await addLabel(p, "ett");
    await addLabel(p, "två");
    await p.locator("[aria-label='More actions']:visible").first().click();
    await p.locator(":is(button, [role=menuitem], li):visible", { hasText: /^Delete/ }).last().click();
    await untilFileRequests(gh, 6, 20000);
    await p.waitForTimeout(1500);
    // The log, not `writes`: a PUT is logged when it arrives, before the stub's delay.
    eq(gh.log.filter((l) => /^PUT .*README\.md$/.test(l)), [], "ingen skrivning hamnar i README.md");
    await open.closeAll();
  }

  group("två bekräftelser tar bort en fil, inte båda");
  {
    // Delete stays in the menu while the first delete is on its way. A second one queued
    // behind it ran after the puck had moved to the surviving file — and deleted that too.
    const gh = githubStub({ delay: (req) => (req.method() === "DELETE" ? 1500 : 50) });
    const data = (d) => {
      Object.assign(d.items.find((i) => i.slug === "a-parent"), { shadowed: ["roadmap/a-parent/README.md"], signals: [{ type: "slug-duplicate" }] });
      return d;
    };
    const p = await open("#alpha/a-parent", { token: true, github: gh.handler, data });
    p.on("dialog", (dlg) => dlg.accept());
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    for (let i = 0; i < 2; i++) {
      await p.locator("[aria-label='More actions']:visible").first().click();
      await p.locator(":is(button, [role=menuitem], li):visible", { hasText: /^Delete/ }).last().click();
      await p.waitForTimeout(200);
    }
    await p.waitForTimeout(3500);
    eq(gh.log.filter((l) => l.startsWith("DELETE")).map((l) => l.split("/contents/")[1]), ["roadmap/a-parent.md"],
      "bara filen som bekräftades tas bort");
    await open.closeAll();
  }

  group("varje issue-länk minns sitt eget tillstånd");
  {
    // A created issue (#42, open) being linked, and #43 chosen before that write landed:
    // the first write recorded `issueState` as it stood by then — the second edit's null —
    // so when #43 failed, #42 came back without its `open`, and a done puck lost
    // `issue-open` until the harvest.
    const gh = githubStub({
      issue: 42,
      failIf: (m) => /issue #43/.test(m),
      delay: (req) => (req.method() === "PUT" ? 1500 : 50),
    });
    const p = await open("#alpha/a-done", { token: true, github: gh.handler });
    p.on("dialog", (dlg) => dlg.accept());
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.locator("button:visible", { hasText: /^Link issue$/ }).first().click();
    await p.locator(":is(button, .row):visible", { hasText: /New issue in/ }).first().click();
    await p.waitForFunction(() => (window.__ROADMAP__.items.find((i) => i.slug === "a-done") || {}).issue === 42);
    await p.locator(".issue-link ~ .issue-editbtn:visible").first().click();
    await p.waitForSelector(".fp-search", { state: "visible" });
    await p.locator(".fp-search").fill("43");
    await p.keyboard.press("Enter");
    await untilFileRequests(gh, 4, 20000);
    await p.waitForTimeout(2500);
    const läge = await p.evaluate(() => {
      const it = window.__ROADMAP__.items.find((i) => i.slug === "a-done");
      return { issue: it.issue, state: it.issueState, flaggor: it.signals.map((g) => g.type) };
    });
    eq(läge, { issue: 42, state: "open", flaggor: ["issue-open"] }, "#43 rullas tillbaka till #42, öppet, med sin flagga");
    await open.closeAll();
  }

  group("en issue-länk till ett annat repo kopplas inte");
  {
    // `issue:` is a number in the puck's own repo. A URL to acme/beta's #12 was stored as
    // `12` on an acme/alpha puck — which names acme/alpha's #12, a different issue.
    const gh = githubStub();
    const p = await open("#alpha/a-now", { token: true, github: gh.handler });
    await p.waitForFunction(() => document.body.classList.contains("viewing-puck"));
    await p.locator("button:visible", { hasText: /^Link issue$/ }).first().click();
    await p.waitForSelector(".fp-search", { state: "visible" });
    await p.locator(".fp-search").fill("https://github.com/acme/beta/issues/12");
    await p.keyboard.press("Enter");
    await p.waitForTimeout(800);
    const läge = await p.evaluate(() => ({
      issue: window.__ROADMAP__.items.find((i) => i.slug === "a-now").issue,
      sagt: (document.querySelector(".toast") || {}).textContent || "",
    }));
    eq([läge.issue, gh.writes.length], [null, 0], "ingenting länkas och ingenting skrivs");
    ok(/acme\/beta/.test(läge.sagt), `och det säger vilket repo länken pekar in i: ${läge.sagt}`);
    if (!(await p.locator(".fp-search:visible").count())) await p.locator("button:visible", { hasText: /^Link issue$/ }).first().click();
    await p.waitForSelector(".fp-search", { state: "visible" });
    await p.locator(".fp-search").fill("https://github.com/ACME/Alpha/issues/12");
    await p.keyboard.press("Enter");
    await untilFileRequests(gh, 2);
    eq(await p.evaluate(() => window.__ROADMAP__.items.find((i) => i.slug === "a-now").issue), 12,
      "en länk in i pucken eget repo, i annan skiftning, länkas som förut");
    await open.closeAll();
  }

  group("New puck erbjuder bara repon där en puck kan skapas");
  {
    // A checklist source reads one file; a puck written into that repo commits and is gone
    // at the next harvest. ＋ Add puck already refused it; the panel listed it, and as the
    // first source it was even the default.
    const gh = githubStub();
    const data = (d) => {
      d.sources.unshift({ repo: "acme/lista", name: "Lista", color: "#777777", adapter: "checklist", path: null, branch: "main", count: 0 });
      return d;
    };
    const p = await open("", { token: true, github: gh.handler, data });
    await p.locator("button[aria-label='New puck']:visible").first().click();
    await p.waitForSelector(".token-panel");
    const förvalt = await p.locator(".token-panel .pick-chip").first().textContent();
    await p.locator(".token-panel .pick-chip").first().click();
    await p.waitForSelector(".pick-mi");
    const val = await p.locator(".pick-mi").allTextContents();
    ok(!/Lista/.test(förvalt), `förvalet är inte checklist-källan: ${förvalt}`);
    ok(val.length > 0 && !val.some((t) => /Lista/.test(t)), `och den finns inte bland valen: ${JSON.stringify(val)}`);
    await open.closeAll();
  }

  group("sökrutans New puck och panelen den öppnar nämner samma repo");
  {
    // Scoped to a checklist repo, the search box's create row said "New puck · Lista" — a
    // repo that cannot hold a puck — while the panel it opened had quietly switched to
    // another. Two functions decided the default; now one does, and it never picks Lista.
    const gh = githubStub();
    const data = (d) => {
      d.sources.unshift({ repo: "acme/lista", name: "Lista", color: "#777777", adapter: "checklist", path: null, branch: "main", count: 0 });
      return d;
    };
    const p = await open("?q=repo%3Aacme%2Flista", { token: true, github: gh.handler, data });
    await p.keyboard.press("Meta+k");
    await p.waitForTimeout(250);
    await p.keyboard.type("Helt ny idé");
    await p.waitForSelector(".suggest-create .suggest-hint");
    const raden = (await p.locator(".suggest-create .suggest-hint").textContent()).replace(/^New puck · /, "");
    await p.locator(".suggest-create").dispatchEvent("pointerdown");
    await p.waitForSelector(".token-panel");
    const panelen = (await p.locator(".token-panel .pick-chip").first().textContent()).trim();
    eq(raden, panelen, "raden och panelen säger samma repo");
    ok(!/Lista/.test(raden), `och det är inte checklist-källan: ${raden}`);
    await open.closeAll();
  }
}
