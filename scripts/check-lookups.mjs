#!/usr/bin/env node
// Can a lookup table answer for a key nobody put in it?
//
// A JavaScript object inherits `constructor`, `toString`, `valueOf`, `hasOwnProperty`
// and the rest, so `TABLE[k]` returns something for those names whether or not the
// table has them. The board is full of tables indexed by strings from outside — a URL
// parameter, a term someone typed, a field written in someone else's puck — and three
// of those answers were reachable:
//
//   ?sort=constructor    the board died on "raw.split is not a function", because
//                        `LEGACY_SORT[raw]` handed back the Object constructor
//   agent: constructor   grouping by Agent died on `byKey[k].push`, and the sidebar
//                        counted the agent as "function Object() { [native code] }1"
//   tag: toString        the same, in ⌘K's tag counts
//
// The remedy is that the tables have no prototype to inherit from: `table()` for a
// lookup written in the source, `dict()` for a map data is poured into. Three questions:
//
//   1. do `table()` and `dict()` — the board's own, lifted from the file that ships —
//      actually produce objects with no inherited answers?
//   2. is an empty object literal ever written in app.js? It is the shape that means
//      "something will fill this", and `dict()` is how that is spelled here.
//   3. is any object literal that is *indexed by a computed key* built bare rather than
//      through `table()`?
//
// ── Why a parser ────────────────────────────────────────────────────────────────
// This gate was first written in tor2dbear/etapp (#9) as a hand-built lexer: 2,223 lines
// of regular expressions deciding what each `{` meant — a block, a literal, a brace in a
// string, a regex or a division. Over 46 review rounds, 22 findings were that lexer
// going red on valid code, and one was a bug in app.js. The mirror then deleted it.
// It comes back here on acorn, a real JavaScript parser: there is no enumeration of
// shapes to get wrong, because the syntax tree already says what every node is.
//
// acorn is a devDependency, pinned to an exact version: no lockfile is committed and CI
// installs with `npm install`, so a range would let a new release change the tree this
// reads without a diff here to say so. It never ships — this script is CI-only,
// `scripts/` is not served and the product's export does not copy it — and
// `pr-preview.yml` already installs the devDependencies for Playwright, so it costs no
// new step. The zero-build rule is about the board, and the board still has no build.
//
// What this does NOT do: follow scopes. A binding is matched by its name, and in two
// namespaces: a literal bound to a variable (`var X = {…}`) answers for `X[k]`, and one
// written as a property value (`X: {…}`, `a.X = {…}`) answers for `….X[k]`. Two unrelated
// things that share a name in the same namespace are treated as one, which errs towards
// reporting, never towards hiding: a false finding is answered by renaming or by
// `table()`, and a real one is never masked by a namesake. Keeping the namespaces apart is
// what stops a view called `all: {…}` from answering for a local array called `all`.
import fs from "node:fs";
import path from "node:path";
import { Parser } from "acorn";
import { liftRegion, ROOT } from "./lib/region.mjs";
import { reporter } from "./lib/report.mjs";

const { fail, report } = reporter("lookups");

// ── 1. the helpers, as the browser gets them ────────────────────────────────────
const { region } = liftRegion("app.js", "dict");
const { table, dict } = new Function(`"use strict";\n${region}\nreturn { table, dict };`)();

// One question, not a list of inherited names: an object whose prototype is
// `Object.prototype` with `constructor` deleted would pass a list and fail this.
for (const [what, made] of [["dict", dict()], ["table", table({})], ["table", table()]]) {
  if (Object.getPrototypeOf(made) !== null) fail(what, `${what}() returned an object with a prototype`);
}
// And it is still a table: what goes in comes out, including under the names that cost
// a crash. `__proto__` is checked on `dict()`, the half that receives data — on a normal
// object that assignment replaces the prototype and stores nothing.
const t = table({ now: "Now", constructor: "C", toString: "T" });
for (const [k, v] of [["now", "Now"], ["constructor", "C"], ["toString", "T"]]) {
  if (t[k] !== v) fail("table", `table() lost ${k}: ${String(t[k])} instead of ${v}`);
}
if (Object.keys(t).length !== 3) fail("table", `table() kept ${Object.keys(t).length} of 3 keys`);
const d = dict();
d["__proto__"] = "P";
d["constructor"] = "C";
if (d["__proto__"] !== "P") fail("dict", "dict() treated __proto__ as the prototype rather than a key");
if (Object.keys(d).length !== 2) fail("dict", `dict() kept ${Object.keys(d).length} of 2 data keys`);

// ── 2 and 3. the source, read as a syntax tree ──────────────────────────────────
export function findings(src) {
  const ast = Parser.parse(src, { ecmaVersion: "latest", sourceType: "script", locations: true });
  const out = [];
  // name → line of a bare, non-empty object literal bound to it, per namespace
  const bare = { v: new Map(), p: new Map() };
  const indexed = []; // { ns, name, line } for every `x[expr]` / `a.b[expr]` with a computed key

  // Every node once, with its parent — acorn-walk would do this, but a dozen lines here
  // is cheaper than a second dependency.
  const walk = (node, parent) => {
    if (!node || typeof node.type !== "string") return;
    node.parent = parent;
    visit(node, parent);
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "start" || key === "end" || key === "parent") continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach((c) => walk(c, node));
      else if (v && typeof v.type === "string") walk(v, node);
    }
  };
  // A literal can reach its binding through a choice — `flag ? {…} : {…}`, `X || {…}`,
  // `(a, {…})` — and is bound just the same. Walked up through those to whatever binds it.
  const PASS = new Set(["ConditionalExpression", "LogicalExpression", "SequenceExpression", "ParenthesizedExpression"]);
  const binder = (node) => {
    let child = node, up = node.parent;
    while (up && PASS.has(up.type)) {
      if (up.type === "ConditionalExpression" && up.test === child) return null;
      if (up.type === "SequenceExpression" && up.expressions[up.expressions.length - 1] !== child) return null;
      child = up; up = up.parent;
    }
    return { child, up };
  };

  // The name a literal is bound to, and in which namespace: `var X = {…}` and `X = {…}`
  // are a variable; `a.X = {…}` and `X: {…}` are a property.
  const nameOf = (node) => {
    if (!node) return null;
    if (node.type === "Identifier") return { ns: "v", name: node.name };
    if (node.type === "MemberExpression" && !node.computed) return { ns: "p", name: node.property.name };
    return null;
  };
  const keyOf = (prop) => {
    if (prop.computed) return null;
    if (prop.key.type === "Identifier") return { ns: "p", name: prop.key.name };
    if (prop.key.type === "Literal" && typeof prop.key.value === "string") return { ns: "p", name: prop.key.value };
    return null;
  };

  const visit = (node, parent) => {
    if (node.type === "ObjectExpression") {
      if (node.properties.length === 0) {
        out.push({ kind: "empty", line: node.loc.start.line, why: "an empty object literal — use dict()" });
        return;
      }
      const at = binder(node);
      if (!at) return;
      const { child, up } = at;
      // A literal handed to table() is the remedy, not the problem.
      if (up && up.type === "CallExpression" && up.callee.type === "Identifier" && up.callee.name === "table") return;
      let b = null;
      if (up && up.type === "VariableDeclarator" && up.init === child) b = nameOf(up.id);
      else if (up && up.type === "AssignmentExpression" && up.right === child) b = nameOf(up.left);
      else if (up && up.type === "Property" && up.value === child) b = keyOf(up);
      if (b && !bare[b.ns].has(b.name)) bare[b.ns].set(b.name, node.loc.start.line);
      return;
    }
    if (node.type === "MemberExpression" && node.computed) {
      // A numeric literal indexes an array; a string literal is a key written in the
      // source, which inherits nothing it did not already say. Everything else is a key
      // that arrives at run time.
      const p = node.property;
      if (p.type === "Literal") return;
      const b = nameOf(node.object);
      if (b) indexed.push({ ...b, line: node.loc.start.line });
    }
  };

  walk(ast, null);
  const seen = new Set();
  for (const { ns, name, line } of indexed) {
    if (!bare[ns].has(name) || seen.has(ns + name)) continue;
    seen.add(ns + name);
    out.push({
      kind: "bare",
      line: bare[ns].get(name),
      why: `\`${name}\` is a bare object literal, and is indexed by a computed key at line ${line} — use table()`,
    });
  }
  return { out, bound: bare.v.size + bare.p.size, sites: indexed.length };
}

// ── the rule, held to a fixture ─────────────────────────────────────────────────
// Each line is a spelling with the answer written next to it. If the reader stops
// seeing a shape, this fails here rather than the gate going quietly blind.
const FIXTURE = [
  ["var m = {};", ["empty"]],
  ["var x = f({});", ["empty"]],
  ["var o = { cols: {} };", ["empty"]],
  ["var LABEL = { a: 1 }; LABEL[k];", ["bare"]],
  ["var s = { cols: { a: 1 } }; s.cols[k];", ["bare"]],
  ["var LABEL; LABEL = { a: 1 }; LABEL[k];", ["bare"]],
  ["var o = {}; o.MAP = { a: 1 }; o.MAP[k];", ["empty", "bare"]],
  ["var o = { 'x-y': { a: 1 } }; o['x-y'];", []],
  // Through a choice: the literal is still what the name is bound to.
  ["var L = flag ? { a: 1 } : { b: 2 }; L[k];", ["bare"]],
  ["var X; X = X || { a: 1 }; X[k];", ["bare"]],
  ["var L = flag ? table({ a: 1 }) : table({ b: 2 }); L[k];", []],
  // Namespaces kept apart: a view called `all` does not answer for a local array.
  ["var V = { all: { label: 'All' } }; var all = []; all[i];", []],
  ["var LABEL = table({ a: 1 }); LABEL[k];", []],
  ["var m = dict(); m[k] = 1;", []],
  ["var LABEL = { a: 1 }; LABEL.a; LABEL['a'];", []],
  ["var xs = [1, 2]; xs[i];", []],
  // What the hand-built lexer got wrong, and a parser cannot: a brace inside a string,
  // a regex or a template is not an object, and a block is not a literal.
  ["if (true) /{}/.test(''); var s = '{}'; var t = `{}`;", []],
  ["function f() {} if (x) {} for (;;) {}", []],
  ["var a = (b + c) / 2; var r = { x: 1 } / 2;", []],
];
for (const [code, want] of FIXTURE) {
  let got;
  try { got = findings(code).out.map((f) => f.kind).sort(); } catch (e) { got = ["throws: " + e.message]; }
  if (JSON.stringify(got) !== JSON.stringify([...want].sort())) {
    fail("fixture", `${JSON.stringify(code)} reports ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  }
}

// A reader its own fixture has just shown to be wrong has nothing to say about app.js.
report();

const APP = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
let real;
try {
  real = findings(APP);
} catch (e) {
  fail("parse", `acorn could not parse app.js: ${e.message}`);
}
if (real) {
  for (const f of real.out) fail(f.kind, `app.js:${f.line}: ${f.why}`);
}

report();
console.log(
  real
    ? `✓ lookups: table() and dict() have no prototype, app.js writes no empty object literal, and none of its ` +
        `${real.bound} bare object literals is indexed by any of its ${real.sites} computed-key sites ` +
        `(read with acorn; ${FIXTURE.length} fixture spellings answer as written)`
    : ""
);
