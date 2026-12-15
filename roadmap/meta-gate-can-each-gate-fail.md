---
title: "A meta-gate: can each gate actually fail?"
status: later
tags: [ci, tooling, product]
created: 2026-12-15
updated: 2026-12-15
---

## Goal

Decide whether this repo wants what tor2dbear/etapp #7 built: `check-checks.mjs`, which
takes each claim in each gate's own success line, applies a mutation that must break it to
a throwaway copy of the tree, and fails unless the gate notices and names it.

## Research

It was the one piece of the September review not ported back when the mirror's deletion
was found (#66–#73). Two reasons it was left: it was written against etapp's five gates,
whose claims and tags have changed in the port (the lookups gate is acorn now, the query
check asks more), so its 1 386 lines would have needed rewriting rather than moving; and
each gate's sabotage was proved by hand in its own PR instead, which covers the claims as
they stand today but not the next edit to a gate.

The argument for it is the one etapp recorded: two gates were caught claiming properties
they did not hold — `export` added to `format.js` left every gate green while every board
write threw — and both were found by luck. The argument against is cost: CI minutes for a
mutation run on every PR, and a large file whose own review history in etapp was mostly
about making the throwaway copy behave like the real tree.

## Open questions

- Per PR, or on a schedule? A nightly run would catch a gate that has gone blind without
  charging every PR for it.
- Smaller: a `tests/` file per gate with its sabotages written as fixtures, run in the
  suite, instead of a general mutation engine?
