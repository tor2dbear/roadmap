---
title: Replace the hand-written lexer with a real parser
status: done
tags: [ci, tooling]
updated: 2026-12-15
created: 2026-09-21
---

## Goal

`scripts/check-lookups.mjs` asserts that app.js builds every lookup through
`table()` / `dict()`, and the central claim is a rule about the source: **an
empty object literal is not written in this file**. To check that, the gate has
to know what each `{` in app.js means — a literal, a block, a function body —
and it answers that with a lexer written by hand out of regular expressions:
brace-kind stacks, a regex-vs-division rule, an identifier alphabet, string and
comment masking. 2 223 lines, against 282 changed lines of app.js.

Replace the reading with a syntax tree. Then a literal is an `ObjectExpression`
and a block is a `BlockStatement` — two node types that cannot be confused,
because they never occur in the same position.

**Done looks like:** the same claims hold, made against a tree; the lexer, the
brace classifier and the comment-blanking floor are gone; reach goes from 287 of
334 variable-keyed reads to all of them; `check-checks.mjs` still breaks every
lookups claim on purpose and still catches each one by name.

Three altitude findings from the review fold into this and need no puck of their
own: scope resolution, a token stream, and the fixture carrying its verdicts as
data. All three are things a parser either gives outright or makes trivial.

## Research

Measured 2026-09-21, Node v22.22.2:

- Node bundles **acorn 8.15.0** at `internal/deps/acorn/acorn/dist/acorn`, but it
  is **not reachable without `--expose-internals`** — plain `require` gives
  `MODULE_NOT_FOUND`. It is an unsupported internal path that can change in a
  patch release.
- With the flag, `acorn.parse(app.js)` takes **93 ms** and finds **365 object
  literals, 0 of them empty** — the gate's central claim, reproduced by a nine-line
  tree walk, with the same answer the 2 223-line gate gives in 0.9 s.

Why this is worth doing rather than continuing: across 46 review rounds on PR #9,
**22 findings were the gate going red on valid code** (`if (true) /{}/`,
`class Empty {}`, `case 1: {}`, `await /{}/`, `({} = source)`, `lookup[1e3]`), and
exactly **one** finding was a live defect in app.js. Each round added one more
hand-written rule for one more spelling of JavaScript. That tail does not
converge. A parser has all of those cases solved already — ESLint is this same
idea (a rule about how code is written) and it delegates the reading to a fork of
acorn rather than doing it by hand.

Three ways in, and the middle one looks right:

| | Cost | Risk |
|---|---|---|
| `--expose-internals` | nothing added | unsupported API; can break on a Node upgrade; CI must pin the Node version |
| **Vendor acorn into `scripts/lib/`** | one third-party file in the repo | none of the kind the rule guards against: no install step, no lockfile, no build-time supply chain; MIT |
| devDependency + `npm ci` | a build step | this is what the zero-build rule actually forbids |

The repo rule is "zero-build and dependency-free, Node builtins only in
`scripts/`". Its purpose is that nobody has to install anything and there is no
supply chain to watch. A checked-in file breaks neither — the same reasoning by
which `format.js` is carried in the source instead of generated.

## Delivered

2026-12-15, in tor2dbear/roadmap — not in etapp, where this puck was written. The whole
September review (etapp #1–#9) had been merged straight into tor2dbear/etapp, which is
generated from this repo, and the mirror run of 2026-10-27 deleted it: the gate, the fix
it guards and this puck. It was ported back PR by PR, and this one arrived already
answered, because the lexer never came back.

**acorn as a devDependency, pinned exactly, not vendored and not `--expose-internals`.** The table above
was written for etapp, where there is no `npm ci`. Here `pr-preview.yml` already runs
`npm ci` for Playwright, so a devDependency costs no new step and no new kind of supply
chain; vendoring would have meant a third-party file to keep current by hand. It stays
CI-only: `scripts/check-lookups.mjs` is not served and the product's export does not
copy it, so the board and the product remain zero-build. CLAUDE.md says so.

**The gate is about 250 lines.** Two rules on the tree: no empty `ObjectExpression` in
app.js, and no bare object literal that is indexed by a computed key. A binding is matched
by name in two namespaces — a variable (`var X = {…}` answers for `X[k]`) and a property
(`X: {…}` answers for `….X[k]`) — because without the split a view called `all: {…}`
answered for a local array called `all`, which was the first four findings on app.js. It
reads all 354 computed-key sites (the lexer reached 287 of 334). Its fixture is 19
spellings with the answer written beside each — three of them the ones the lexer got wrong
(`if (true) /{}/`, a brace in a string, `{ x: 1 } / 2`), three a literal reached through
`?:` or `||`.

**Measured against the code it guards.** Run over app.js from before the fix, it reports
98 failures — 69 empty literals and 29 bare tables, `STATUS_LABEL` and `LEGACY_SORT` among
them — which is the set etapp #9 fixed. Over today's app.js, none. The end-to-end check that
etapp could only do by hand is a test here: `board.test` loads `?sort=constructor` and
groups by agent, owner and label with pucks whose fields are named `constructor`,
`toString`, `__proto__` and `valueOf`, and it fails on the old code with every one named.

**Not ported:** `check-checks.mjs`, the meta-gate that mutates each gate to prove it can
fail. Each gate's sabotage was proved in its own PR instead. Whether the meta-gate belongs
here is its own question.

## Open questions

All three answered on delivery, kept here as they were asked:

- ~~Vendor or `--expose-internals`?~~ Neither — a devDependency, pinned exactly, for the
  reason under *Delivered*. CLAUDE.md says what is allowed and why.
- ~~Does the 144/95 fixture survive?~~ No. The new fixture is 19 spellings of the rule,
  three of them the lexer's old false alarms, kept as proof a parser does not repeat them.
- ~~The success line has to be rewritten to claim exactly what is true.~~ It names what it
  read and what it found; the one boundary left, that it follows names and not scopes,
  is stated in the script's header.

The goal's last criterion — `check-checks.mjs` still breaking every claim on purpose — was
dropped with that file; see *Delivered*.
