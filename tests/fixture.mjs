// The harness the board tests share: a static server, a browser, and one way to put
// known data in front of the page.
//
// Data goes in at the *network* layer — `page.route` answers the request for
// `data/roadmap.js` with our own payload — and never by poking `window.__ROADMAP__`
// after load. Poking races the boot: the board reads the global once, on load, so a
// test that sets it afterwards is measuring whichever of the two happened to win.
// That produced two false passes before this was written down.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { PAYLOAD } from "./data.mjs";

const ROOT = normalize(join(fileURLToPath(new URL(".", import.meta.url)), ".."));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

export async function serve() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(req.url.split("?")[0]);
    // Contain the read inside the repo: a served path is data, and `..` in it is a
    // request to read something the board never ships.
    const file = normalize(join(ROOT, path === "/" ? "/index.html" : path));
    // The separator matters: without it `/../roadmap-secrets/x` normalises to a
    // sibling directory that still *starts with* the repo path as a string.
    if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  return { origin: `http://127.0.0.1:${port}`, close: () => new Promise((ok) => server.close(ok)) };
}

// `open("?group=repo", { data: p => …, colorScheme, viewport })`
// `getBrowser` rather than a browser: it is called on the first `open()` and never at
// all by a file that only reads the repo (`shipping`, `parse`). See `withBrowser`.
export async function makeOpener(getBrowser, origin) {
  const pages = [];
  async function open(query = "", opts = {}) {
    const page = await (await getBrowser()).newPage({
      viewport: opts.viewport || { width: 1400, height: 900 },
      colorScheme: opts.colorScheme || "light",
      deviceScaleFactor: opts.deviceScaleFactor || 1,
      // Touch emulation, which is what makes `(pointer: coarse)` match. A viewport
      // width cannot answer for an iPad or a phone in landscape — both are wide *and*
      // touch — and that is the case the editor's 16px floor turns on.
      hasTouch: !!opts.hasTouch,
    });
    pages.push(page);
    // A write path only exists when a token does — every editable control in the rail
    // is gated on one. Seeded before load, because the board reads it while building.
    if (opts.token) {
      await page.addInitScript((t) => { try { localStorage.setItem("roadmap-gh-token", t); } catch (e) {} },
        typeof opts.token === "string" ? opts.token : "ghp_test");
    }
    if (opts.github) await page.route("https://api.github.com/**", opts.github);
    // A cold load, which is the only state where `font-display: swap` is observable: the
    // woff2 is held back so the board renders against the fallback metrics and the real
    // ones arrive afterwards. Anything measuring text at render time is wrong in that
    // window, and right again only if something re-measures.
    if (opts.slowFonts) {
      await page.route("**/*.woff2", async (route) => {
        await new Promise((r) => setTimeout(r, opts.slowFonts === true ? 1500 : opts.slowFonts));
        return route.continue();
      });
    }
    const payload = opts.data ? opts.data(structuredClone(PAYLOAD)) : PAYLOAD;
    await page.route("**/data/roadmap.js", (route) =>
      route.fulfill({
        contentType: "text/javascript; charset=utf-8",
        body: "window.__ROADMAP__ = " + JSON.stringify(payload) + ";",
      }));
    // `load` waits for every subresource, the delayed woff2 included — which would close
    // the very window `slowFonts` exists to open. `commit` returns as soon as navigation
    // starts; the board is waited for below either way.
    await page.goto(origin + "/index.html" + query, opts.slowFonts ? { waitUntil: "commit" } : undefined);
    // The board renders from the payload synchronously on load; this waits for the
    // first paint of a column rather than for a fixed delay, so a slow machine does
    // not turn into a flake.
    await page.waitForSelector(".board", { state: "attached" });
    await page.waitForFunction(() => document.querySelectorAll(".column, .list-group").length > 0
      || !!document.querySelector(".board")?.textContent.trim(), null, { timeout: 10000 });
    return page;
  }
  open.closeAll = async () => { await Promise.all(pages.splice(0).map((p) => p.close())); };
  return open;
}

export async function withBrowser(fn) {
  const site = await serve();
  // Launched on the first page anyone opens, not up front. `shipping` and `parse` read
  // the repo and never open one, and making them pay for a chromium launch is what kept
  // the shipping guard *out* of the deploy path: `npm run deploy` and `sync.yml` install
  // the npm packages but not the browser binary, so a guard that needed one could not
  // run there. Lazy, it can — which is the whole point of a guard that guards.
  // `chromium` resolves to the headless shell when only that is installed, which is the
  // smaller download and needs fewer system libraries — so CI installs the shell and
  // nothing here has to know which one it got.
  let browser = null;
  const getBrowser = async () => (browser = browser || await chromium.launch());
  try {
    const open = await makeOpener(getBrowser, site.origin);
    return await fn({ open, origin: site.origin, browser: getBrowser });
  } finally {
    if (browser) await browser.close();
    await site.close();
  }
}

// Clicking a tray row, with the missing-row case answered here rather than by a
// 30-second Playwright timeout and a stack trace. A test that fails because the row
// it needed was absent should say *that* — the timeout says "click failed", which is
// true and useless.
export async function trayEye(page, text) {
  const row = page.locator(".hidden-col").filter({ hasText: text });
  if (await row.count() === 0) {
    const rows = await page.locator(".hidden-col").allTextContents();
    throw new Error(`ingen fackrad matchar ${JSON.stringify(text)} — facket har: ${JSON.stringify(rows.map((r) => r.replace(/\s+/g, " ").trim()))}`);
  }
  await row.first().click({ timeout: 5000 });
  await page.waitForTimeout(150);
}

export function snapshot(page) {
  return page.evaluate(() => ({
    columns: [...document.querySelectorAll(".board > .column:not(.hidden-cols) .col-head h2")]
      .map((h) => h.textContent.trim()),
    tray: [...document.querySelectorAll(".hidden-col")]
      .map((r) => r.textContent.replace(/\s+/g, " ").trim()),
    chips: [...document.querySelectorAll(".fchip-label")].map((c) => c.textContent.trim()),
    groups: [...document.querySelectorAll(".list-group .lh-label")].map((e) => e.textContent.trim()),
    query: new URLSearchParams(location.search).get("q"),
  }));
}

// A stand-in for GitHub's Contents API, so a write can be asserted on what it would
// *commit* rather than on what the board happens to render afterwards. `writes`
// collects every PUT with its path and its decoded file, in order — the order is half
// the assertion when a relation takes two commits.
export function githubStub(opts = {}) {
  const writes = [];
  // `readOnly` answers the permissions probe with push:false for those repos, which is
  // how the board learns a repo it can see is one it cannot write.
  const readOnly = new Set(opts.readOnly || []);
  // `failWrites` rejects every PUT, which is the only way to see the rollback half of
  // an optimistic edit — the half a passing write never exercises.
  const failWrites = !!opts.failWrites;
  // `extra` adds frontmatter lines to the file the GET serves — what the repo says now,
  // which a write has to start from rather than from the board's older copy. `missing`
  // answers every file read with 404: the puck moved or was removed since the harvest.
  // `log` records each request in order, so a test can ask which one came first.
  const extra = opts.extra || "";
  const log = [];
  const ok = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  return {
    writes,
    log,
    async handler(route) {
      const req = route.request();
      log.push(req.method() + " " + new URL(req.url()).pathname + new URL(req.url()).search);
      // `delay` holds every answer that long; a function decides per request.
      const wait = typeof opts.delay === "function" ? opts.delay(req) : opts.delay;
      if (wait) await new Promise((r) => setTimeout(r, wait));
      if (req.method() === "PUT") {
        const b = JSON.parse(req.postData() || "{}");
        writes.push({
          path: decodeURIComponent(new URL(req.url()).pathname.replace(/^\/repos\//, "").replace("/contents/", ":")),
          branch: b.branch || "",
          content: b.content ? Buffer.from(b.content, "base64").toString("utf8") : "",
          message: b.message || "",
        });
        // `failIf` fails only the writes whose commit message it accepts, with a 409 — a
        // conflict, which leaves the repo writable, so a later write can still land.
        // `createReply` answers a create (a PUT without a sha) with the status and message
        // GitHub would, for the error paths of creating a puck.
        if (opts.createReply && !b.sha) return route.fulfill({ status: opts.createReply.status, contentType: "application/json", body: JSON.stringify({ message: opts.createReply.message }) });
        if (opts.failIf && opts.failIf(b.message || "")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ message: "Conflict" }) });
        if (failWrites) return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ message: "Forbidden" }) });
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ content: { sha: "sha" } }) });
      }
      // A field edit reads the file before it writes it, and commits against *that*
      // read's sha — so a GET has to answer with something parseable.
      // `body` sets what that file says below its frontmatter: a body edit is refused when
      // the file's body is not the one the editor opened with, so a test that saves a body
      // has to serve the file the board is showing.
      if (req.url().includes("/contents/")) {
        if (opts.missing) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ message: "Not Found" }) });
        const md = "---\ntitle: Placeholder\nstatus: now\n" + extra + "updated: 2026-08-20\n---\n\n" + (opts.body != null ? opts.body : "Body") + "\n";
        return route.fulfill(ok({ sha: "sha", content: Buffer.from(md).toString("base64") }));
      }
      // `issue` answers creating an issue with that number, open — the half of "New issue"
      // that succeeds before the link to it is written.
      if (opts.issue && req.method() === "POST" && /\/issues$/.test(new URL(req.url()).pathname)) {
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ number: opts.issue, state: "open" }) });
      }
      const m = /\/repos\/([^/]+\/[^/?]+)/.exec(req.url());
      const repo = m && m[1];
      return route.fulfill(ok({ login: "tester", permissions: { push: !repo || !readOnly.has(repo) } }));
    },
  };
}
