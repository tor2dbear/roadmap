---
title: "Review the filter surface: chips, panel, chip row"
status: done
tags: [review, ui]
updated: 2026-12-21
created: 2026-09-21
parent: read-the-board-surface-by-surface
order: 80
---

## Goal

**app.js 872–931, 6945–7219, 8510–8820, 9321–9531 — 857 lines.** Four places that
edit one query.

- 872–931 `editing the filter`
- 6945–7219 `filter chips`
- 8510–8526 `Filter popover (view-header)`
- 8527–8820 `the filter panel`
- 9321–9531 `the chip row`

**Done looks like:** every control here produces a query the grammar in AGENTS.md
can name, and every query the grammar can name survives a round trip through the
controls without changing meaning.

## Research

The query grammar is the board's public surface — it is what a link carries, what
an agent writes, and what a saved view stores. #5 read the query *model*
(599–871); this slice reads the four editors on top of it.

The round trip is the claim worth testing, because it is the one that can quietly
lose a term: a query typed by hand, rendered as chips, edited by one chip, and
read back. Negation (`-`), value lists (`a,b`), `has:` and the derived `is:`
namespace are each a way for that trip to lose something.

## Open questions

- `-has:agent` is the only way to name an absence. Can the chip row express it, or
  does a round trip through the UI drop it?

## Outcome

**2026-12-21.** Two cold reads: one of the query's round trip through the chips, the
column terms and the chip row, and one of the filter panel as an interface. Each finding
was reproduced in Chromium before it was fixed. Each fix has a check in
`tests/filterpanel.test.mjs`, or a grammar case in `scripts/check-query.mjs`, that fails
on the old code.

- **P1: a tick turned an OR into an AND.** On `?q=is:stale,member`, ticking *Is a parent*
  split the term into `is:stale is:member,parent`, which matches nothing. A term carrying
  values the section does not own is now edited where it stands.
- **P1: values with capitals could never be picked.** The panel asked with the value's own
  case against lowercased data. A tag `UI-Kit` was hidden, and an owner `TorBear` took the
  whole Owner row with it. The panel's values are now keyed in lowercase, and the label
  keeps its case.
- **P1: a value with `,` or `"` wrote a different query from the one it showed.** A tag
  `a,b` became "a or b", and could never be unticked. The grammar has no spelling for
  such a value, so the panel no longer offers it.
- **Unticking a value held in two terms** (`tag:ui tag:dx`) added it to the first term
  instead. It is now removed from every term that holds it.
- **A negated value was invisible**, and ticking it wrote `-tag:ui tag:ui`. The row now
  says *excluded*, a tick replaces the exclusion, and the field's count includes it.
- **A place the sidebar cannot show** (`repo:nope`, or `repo:alpha repo:beta`, an AND that
  two pressed rows cannot express) had no chip, and so no way out. It is chipped now.
- **Search inside a facet** matched the id, not the title the row shows.
- **Escape at level two** closed the whole surface while Back went back one level. Escape
  now takes the way back on every levelled surface (`surfaceLevel`).
- **Focus fell to `<body>`** on every in-panel action. Focus now goes into a level when it
  opens (not the search on touch, where it would raise the keyboard). It returns to the
  row you came from on Back, and to the checkbox you ticked.
- **The grammar:**
  - A quoted token is now always text. Before, `"status: now"` parsed as a status term.
  - `owner:@x` takes the `@` the board writes. Both are in AGENTS.md.
- **`.fp-val:hover`** is behind `(hover: hover)`. Nothing could fell this one: a sticky
  hover did not reproduce under emulation. It is the rule, not a measured fix.

The open question: `-has:agent` survives the round trip. It is chipped as *No agent*, it
selects the unrouted pucks, and it survives the removal of a sibling chip. The column menu
writes it ("Show only this" on Unrouted). The filter panel has no section for it, which is a
missing control rather than a term that gets lost.

