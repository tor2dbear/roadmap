// The two parsers that decide what a puck says: the frontmatter reader, and the one
// that turns a typed issue reference into a number. Neither needs a browser, so this
// file ignores the context the runner hands it.
//
// Both bugs here were found in an audit last August (#4) and outlived the branch that
// fixed them, because that branch went stale before it landed. They are re-cut against
// today's code with the checks the old one never had.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as fm from "../scripts/lib/frontmatter.mjs";
const { parseFrontmatter } = fm;
import { group, eq, ok } from "./assert.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// `parseIssue` sits inside app.js's IIFE and is not exported, and its only caller
// writes to GitHub, so the board cannot be driven into it from a test without a token.
//
// Asserting against a hand-copied duplicate would be worse than no test: the copy
// keeps passing after the real function changes, which is the exact failure this whole
// suite exists to avoid. So the check lifts each function's *own source* out of the
// file by name and evaluates that. Rename or delete one and `lift` throws with the
// name it could not find, rather than quietly measuring nothing.
async function lift(file, name, scope = {}) {
  const src = await readFile(ROOT + file, "utf8");
  const head = src.indexOf("function " + name + "(");
  if (head === -1) throw new Error(`${name} finns inte längre i ${file}`);
  let i = src.indexOf("{", head), depth = 0, end = -1;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}" && --depth === 0) { end = j + 1; break; }
  }
  if (end === -1) throw new Error(`hittade inte slutet på ${name} i ${file}`);
  // `scope` supplies the names the lifted function calls but does not define — its
  // collaborators, imported for real rather than copied, for the same reason as above.
  const names = Object.keys(scope);
  return new Function(...names, "return (" + src.slice(head, end) + ")")(...names.map((n) => scope[n]));
}

export async function run() {
  const parseIssue = await lift("app.js", "parseIssue");
  const issueRepo = await lift("app.js", "issueRepo");
  // `formatValue` is format.js's now — the one encoder the board and the CLI share — and
  // reaches this file through frontmatter.mjs's re-export, so the round trip below uses
  // the real function rather than a lifted copy.
  const { formatValue } = fm;
  if (typeof formatValue !== "function") throw new Error("formatValue exporteras inte längre av scripts/lib/frontmatter.mjs");

  group("frontmatter läses som den skrevs");
  {
    // A BOM does not start with `---`, so the fence check missed and every field
    // became body. Silent, and only on editors that emit one.
    const bom = parseFrontmatter("﻿---\nstatus: now\ntitle: Ett\n---\nbrödtext\n");
    eq(bom.data.status, "now", "BOM före hakarna hindrar inte fälten");
    eq(bom.body.trim(), "brödtext", "och brödtexten är fortfarande brödtext");

    // `#` opens a comment only after whitespace — the narrow rule matters, because the
    // wide one would eat the two values below.
    eq(parseFrontmatter("---\nstatus: now # obs\n---\n").data.status, "now",
      "efterföljande kommentar hör inte till värdet");
    eq(parseFrontmatter("---\ntitle: C# tips\n---\n").data.title, "C# tips",
      "men en brädgård utan blanksteg före är text");
    // This used to assert "#123" — a bare value opening with `#`, kept as text. YAML
    // reads it as an empty value followed by a comment, and pucks are read by other
    // people's tools too, so the reader now agrees with YAML and the writer quotes it
    // (the round trip below holds that). Changed with the port of tor2dbear/etapp #1.
    ok(!parseFrontmatter("---\ntitle: #123\n---\n").data.title,
      "ett värde som börjar med brädgård efter blanksteg är en kommentar, som i YAML");

    eq(parseFrontmatter('---\ntitle: "En \\"sak\\""\n---\n').data.title, 'En "sak"',
      "escaper i dubbelcitat avkodas");
    eq(parseFrontmatter("---\ntitle: 'it''s'\n---\n").data.title, "it's",
      "och YAML:s enda escape i enkelcitat");
    eq(parseFrontmatter('---\ntitle: "[WIP] x"\n---\n').data.title, "[WIP] x",
      "ett citerat värde med hakparentes är en sträng, inte en lista");
    eq(parseFrontmatter("---\ntags: [a, b]\n---\n").data.tags, ["a", "b"],
      "en riktig lista är fortfarande en lista");
  }

  group("läsaren tappar inget av det författaren skrev");
  {
    // From the codebase review that ran in tor2dbear/etapp (#1). Every defect had one
    // shape: the reader and the writer disagreed, and the disagreement resolved in the
    // direction that made a puck look readier than it was. Ported here when the mirror
    // was found to have overwritten that repo.
    const fm = (s) => parseFrontmatter("---\n" + s + "\n---\n").data;
    eq(fm("depends: [a, b] # obs").depends, ["a", "b"],
      "en kommentar efter en lista gör den inte till en sträng");
    eq(fm("depends:\n  - a\n  - b").depends, ["a", "b"],
      "en blocklista läses — den tappades förut, och puckens blockerare med den");
    eq(fm("tags:\n- ui\n- api\nstatus: now").status, "now",
      "och fältet efter blocklistan läses fortfarande");
    ok(!fm("depends: # inget än").depends || fm("depends: # inget än").depends.length === 0,
      `en kommentar öppnar inte ett värde: ${JSON.stringify(fm("depends: # inget än").depends)}`);
    eq(fm('tags: ["release,one", two]').tags, ["release,one", "two"],
      "ett citerat kommatecken delar inte posten");
    eq(fm('title: "a, b" # c').title, "a, b",
      "ett citat stänger värdet, och det som följer efter är en kommentar");
  }

  group("läsaren och skrivarna är överens om var ett fält slutar");
  {
    // Only an absent value opens a block sequence. `title: ""` used to open one, so the
    // reader took the items below as the title while the writers replaced only the
    // header line.
    const tom = parseFrontmatter('---\ntitle: ""\n- a\n- b\nstatus: now\n---\n').data;
    eq(tom.title, "", "en citerad tom sträng är en tom sträng, inte en lista");
    // An unterminated quote is a typo: the comment after it is still a comment.
    eq(parseFrontmatter('---\ntitle: "Fix login # TODO\n---\n').data.title, "Fix login",
      "ett citat som aldrig stängs sväljer inte kommentaren efter sig");
  }

  group("en nyckel som heter som ett ärvt namn är en nyckel");
  {
    // `__proto__:` in someone else's puck set the prototype of the parsed object instead
    // of storing a key, and took nothing visible with it. From tor2dbear/etapp #9.
    const d = parseFrontmatter("---\n__proto__: x\nstatus: now\n---\n").data;
    eq(Object.keys(d), ["__proto__", "status"], "__proto__ är en vanlig nyckel bland de andra");
    eq(d.status, "now", "och resten läses som vanligt");
  }

  group("tavlan läser en lista i filen som harvestern läser den");
  {
    // `tags: a, b` is one label to the harvester. The board read it as two, so removing
    // the label it showed removed nothing and said "saved".
    const { readList } = globalThis.__PUCK_FORMAT__;
    eq(readList("---\ntags: ui, api\n---\n", "tags"), ["ui, api"], "en bar lista med komma är ett värde");
    eq(readList("---\ntags: [ui, api]\n---\n", "tags"), ["ui", "api"], "en hakparentes är en lista");
    eq(readList("---\ntags:\n  - ui\n  - \"a b\"\n---\n", "tags"), ["ui", "a b"], "och en blocklista likaså");
    eq(readList("---\ntitle: x\n---\n", "tags"), [], "och ett fält som saknas är tomt");
    eq(parseFrontmatter("---\ntags: ui, api\n---\n").data.tags, "ui, api", "som harvesterns läsare");
  }

  group("tavlans skrivare skriver det CLI:t skriver");
  {
    // The board writes through format.js's setField since the port of etapp #6, so these
    // are the board's writes as much as the CLI's — the two had their own copies before,
    // and the board's wrote `@frontend` bare, `order` through String(), and refused a puck
    // that opened with a BOM.
    const { setField } = globalThis.__PUCK_FORMAT__;
    const puck = "---\ntitle: T\nstatus: next\n---\n\nBody.\n";
    const tag = setField(puck, "tags", ["@frontend", "release #1"]);
    eq(parseFrontmatter(tag).data.tags, ["@frontend", "release #1"], "en tagg som YAML läser annorlunda citeras");
    ok(/tags: \["@frontend", "release #1"\]/.test(tag), `och syns citerad i filen: ${tag.split("\n")[3]}`);
    const rank = setField(puck, "order", 5e-7);
    // YAML 1.1's float: a point in the mantissa. A bare `5e-7` is a string to PyYAML.
    const line = rank.split("\n").find((l) => l.startsWith("order:")) || "";
    ok(/^order: -?\d+\.\d*(e[-+]\d+)?$/.test(line), `en halverad rang skrivs som ett tal YAML läser som tal: ${line}`);
    const bom = setField("\uFEFF" + puck, "status", "now");
    ok(bom != null && bom.startsWith("\uFEFF---") && /status: now/.test(bom),
      "en puck med BOM går att redigera, och behåller sin BOM");
  }

  group("skrivaren och läsaren möts");
  {
    // The actual defect: `formatValue` quotes a title with JSON.stringify, and the
    // reader used to slice the quotes off without decoding. Both real functions are
    // used here, so the round trip is the assertion — not either end's own idea of it.
    // The list is chosen against `formatValue`'s own rule, not around it: it quotes
    // only when the title holds a `:` or a `#`. A title with a quote but neither of
    // those is written bare and round-trips even on the broken reader — so a set made
    // only of those passes without proving anything. The first two below are the ones
    // that actually corrupt: quoted *and* carrying a quote to escape.
    const titles = [
      'Puck: en "sak"',
      'C# med "citat"',
      'En "sak"',
      "Puck: med kolon",
      "C# och #123",
      "[WIP] utkast",
      "vanlig titel",
    ];
    for (const t of titles) {
      const written = formatValue("title", t);
      const read = parseFrontmatter("---\ntitle: " + written + "\n---\n").data.title;
      eq(read, t, `rundgång: ${JSON.stringify(t)}`);
    }
  }

  group("issue-referensen läses från rätt siffror");
  {
    const url = "https://github.com/acme/alpha/issues/12";
    eq(parseIssue("42"), 42, "ett blankt tal");
    eq(parseIssue("#42"), 42, "med brädgård");
    eq(parseIssue(url), 12, "en hel URL");
    // The bug: a link copied out of a comment thread carries the comment's id last.
    eq(parseIssue(url + "#issuecomment-345"), 12, "URL med kommentarsfragment");
    eq(parseIssue(url + "?utm=x&n=7"), 12, "URL med frågesträng");
    eq(parseIssue("skräp"), null, "text utan siffror avvisas");
    eq(parseIssue("abc123"), null, "och ett tal som sitter fast i text");
    ok(parseIssue("") === null, "tomt avvisas");
    eq([issueRepo(url), issueRepo("42"), issueRepo(url + "#issuecomment-345")], ["acme/alpha", null, "acme/alpha"],
      "en URL säger vilket repo den pekar in i, ett nummer gör det inte");
  }

  group("en ny rang räknas mot hela kolumnen");
  {
    const orderBetween = await lift("app.js", "orderBetween", { ORDER_STEP: 10 });
    const p = (order) => ({ order });
    // Visible 10 and 30; a filter hides 20. The midpoint of the visible pair is 20 —
    // the hidden card's rank, and two pucks on one rank have no order between them.
    eq(orderBetween(p(10), p(30), [10, 20, 30]), { order: 15 }, "inte på ett dolt korts rang");
    eq(orderBetween(p(10), null, [10, 20]), { order: 15 }, "sist bland de synliga men före ett dolt");
    eq(orderBetween(null, p(30), [20, 30]), { order: 25 }, "överst bland de synliga, efter ett dolt");
    eq(orderBetween(null, null, [40]), { order: 30 }, "överst i en kolumn vars rangade alla är dolda");
    eq(orderBetween(p(10), p(30), [10, 30]), { order: 20 }, "utan dolda kort: mittpunkten som förut");
    // Two cards on one rank — the harvest's default when nobody ranked them — used to read
    // as "below an unranked puck", which sent the user looking for a puck with no rank.
    eq(orderBetween(p(10), p(10), [10, 10]), { why: "tie" }, "två på samma rang säger det");
    eq(orderBetween(p(null), p(10), [10]), { why: "unranked" }, "under en orangad puck säger det");
    eq(orderBetween(p(1), p(1 + Number.EPSILON), [1, 1 + Number.EPSILON]), { why: "gap" }, "och när flyttalen tar slut");
  }

  group("en målmånad blir sista dagen i just den månaden");
  {
    const endOfMonth = await lift("app.js", "endOfMonth");
    eq(endOfMonth("2026-11"), "2026-11-30", "november");
    eq(endOfMonth("2028-02"), "2028-02-29", "skottår");
    // Date.UTC läser år 0–99 som 1900–1999: kolumnen 0050-03 skrev 1950-03-31.
    eq(endOfMonth("0050-03"), "0050-03-31", "ett år under 100 blir inte 1900-tal");
  }
}
