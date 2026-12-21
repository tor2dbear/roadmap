---
title: Review grouping and ordering
status: done
tags: [review, ui]
updated: 2026-12-21
created: 2026-09-21
parent: read-the-board-surface-by-surface
order: 40
---

## Goal

**app.js 5165–5462 and 6514–6944 — 729 lines.**

- 5165–5462 `grouping`
- 6514–6944 `the ordering is a chain`

**Done looks like:** every grouping field produces columns that partition the
pucks — each puck in exactly one column, no puck lost — and the ordering chain is
read as a chain, with each link's tie-break stated.

## Research

This is where PR #9's deferred behavioural half lands: CI has no browser, so
"every puck lands in exactly one column whatever its agent is called" was measured
by hand rather than by a gate. The design for closing it is written in #9's
description — `groupsOf` takes its grouping as a parameter instead of reaching for
`activeGroup()`, and then a fence around it, `presentKeys` and `GROUPS` lifts
cleanly, with the probe supplying a fixture payload rather than a stub.

That work belongs to this puck. It is the reason this slice is worth more than its
729 lines suggest: it is the one that can turn a hand measurement into a gate.

The four orthogonal axes from AGENTS.md are the thing to hold onto while reading:
`status` is which column, `order` is the place in it, `priority` is how much it
matters, `target` is roughly when. They are never to be conflated, and an ordering
chain is exactly where they would be.

## Open questions

- `roadmap.mjs` once returned `NaN` from a comparator built out of
  `Object.fromEntries`; #9 fixed that one and the note beside it records paying for
  a NaN comparator before. Does the board's chain have the same shape anywhere?

## Outcome

**2026-12-21.** The partition is a gate now. It was not built the way the research planned:
there was no parameterised `groupsOf` with a lifted probe, because CI does have a browser
these days. `tests/partition.test.mjs` asks the renderers themselves:

- For each of the six views × archive on/off, the board with no grouping, drawn as a list,
  gives the visible set: one row per puck, checked against the board's own count.
- Every grouping in both layouts (168 boards) must then draw exactly that set. A tree's root
  parent counts when it is drawn as its own heading. A puck missing, drawn twice, or drawn
  while not visible fails the gate.
- Sabotaged two ways — an agent column that drops a puck, and a root left as a row as well
  as a heading — and both were caught.

A cold read of both sections found no partition break and no NaN or inconsistent comparator.
`statusRank`'s Infinity, an unknown priority and an absent value all reach the chain as
`null`, and `title` closes it. It did find:

- **Fixed:** every grouping but `status` sorted by `order` across statuses — the two axes
  conflated. They all propose `status,order,updated` now (see `docs/ui-decisions.md`). The
  review of that change found that the URL reader and `effectiveParams` judged a chosen
  ordering against the stored grouping rather than the drawn one, which in the inbox
  dropped a chosen `order,updated` from its link. Both now ask the drawn grouping.
- **Fixed:** `updated` and `created` were not checked at harvest, so `updated: 3 nov 2026`
  sorted as the newest puck on the board and never went stale. Both go through
  `normalizeDate`, as `target` does.
- **Fixed:** `endOfMonth` mapped years 0–99 to 1900–1999.
- **Open:** item ids are `<repo name>/<slug>`, so two sources with the same repo name under
  different owners (two forks) give two pucks one id. The parent tree then loses one, and
  creating a puck refuses a slug that is free. Changing the id format reaches links and
  saved views, so it is a puck of its own rather than a fix here.

The open question: the board's chain has no comparator of the NaN shape `roadmap.mjs` once had.

