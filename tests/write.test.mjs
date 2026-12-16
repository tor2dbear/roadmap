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
  if (await p.locator(".token-input").count()) await p.locator(".token-input").press("Escape", { timeout: 2000 }).catch(() => {});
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
}
