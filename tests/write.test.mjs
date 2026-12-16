// The board's write path, measured at the commit: what each edit actually sends to
// GitHub, given what the file says *now*. The board shows a harvest that can be an hour
// old, and every finding here was a write computed from that copy instead of the file.
import { githubStub } from "./fixture.mjs";
import { group, eq, ok } from "./assert.mjs";

const trigger = (page, text) => page.locator(".prop-trigger", { hasText: text });

// Add one label through the board's own picker, waiting on the surface rather than on
// a time — a loaded machine made fixed waits miss the field.
async function addLabel(p, tag) {
  await p.locator(".issue-editbtn", { hasText: /^Edit$/ }).first().click();
  await p.waitForSelector(".token-input", { state: "visible" });
  await p.locator(".token-input").fill(tag);
  await p.keyboard.press("Enter");
  await p.keyboard.press("Escape");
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
}
