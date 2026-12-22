---
title: Read the board surface by surface
status: done
tags: [review]
updated: 2026-12-22
created: 2026-09-21
order: 10
---

## Goal

> **Moved here 2026-12-15** from tor2dbear/etapp, where this puck and its eight children
> were written on a branch that never merged. The nine PRs in the table below were merged
> straight into etapp, which is generated from this repo, so the mirror run of 2026-10-27
> deleted them; they came back here as #66–#69, #71–#73. The line numbers in this puck
> are September's and have moved since — the surfaces have not.

app.js is 11 792 lines in one IIFE. Nine merged pull requests have read parts of
it, and the parts they read were almost all the **data path** — the harvest, the
format, the renderer, the query, the references. The **interaction surface** is
largely unread.

This puck is the parent. Its children are one surface each, sized so a review can
hold the whole surface in view at once — which is the point, and the lesson #9
paid for: the defect that costs the most review rounds is correct-looking code
whose premise about a *different part of the file* is wrong, and a reader who
only sees a fragment cannot see it.

**Done** when every child is done, or explicitly dropped with a reason.

## Research

What the nine merged PRs covered:

| | Surface |
|---|---|
| #1 | the harvest pipeline (`harvest.mjs`) |
| #2, #3 | CI, and `format.js` |
| #4 | the markdown renderer — app.js 350–598 |
| #5 | the query model — app.js 599–871 |
| #6 | puck writing (YAML) |
| #7 | the meta-check: can each gate actually fail? |
| #8 | references, blockers, cycles |
| #9 | the lookup tables (48–211) and the column surface (5463–6513) |

The coverage map for what is left, so no line is dropped silently:

| Lines | Size | Child |
|---|---|---|
| 9608–11793 | 2 186 | the write path |
| 2520–4445 | 1 926 | the scrollport and the port around it |
| 1142–1489, 1695–2390, 7401–8007 | 1 613 | the view's shape |
| 932–1141, 7220–7400, 8821–9320, 9532–9607 | 1 003 | the shell |
| 872–931, 6945–7219, 8510–8820, 9321–9531 | 857 | the filter surface |
| 2391–2519, 4446–5164 | 848 | the detail pane |
| 5165–5462, 6514–6944 | 729 | grouping and ordering |
| 8008–8509 | 502 | search, ⌘K and keyboard |

**Not slated, and why** — the distinction between "deliberately out of scope" and
"nobody looked" is one this board keeps having to make, so it is written down:

- `demo mode` (7–47) — a fixture, exercised by every browser run.
- `auto-status` (212–349) — reachable from the harvest side, read in #1.
- `the horizon` (1490–1550) — 61 lines of date arithmetic, covered by the format gate.
- `inline icons` (1551–1694) — static SVG paths, no logic.

## Open questions

- Order. The children are ranked by the risk argument rather than by size: the
  write path is a tenth of the scrollport and has far more to lose, because it is
  the only place in the board where the browser *writes*. That ranking is a
  recommendation, not a decision.
- Whether the gate review (`replace-the-hand-written-lexer-with-a-real-parser`)
  should come before the later children. It does not block any of them, but while
  the gate reads app.js with a hand-written lexer, every child that adds a table
  risks a round lost to a false red. That cost was paid 22 times in #9.

## Outcome

**2026-12-22.** Every child is done. Each was read by two cold reviewers in break mode,
every finding was reproduced in Chromium before it was fixed, and every fix landed with a
check that fails on the old code — or a note beside it saying why nothing can.

| Child | PR |
|---|---|
| the write path | #77, #78, #79, #82 |
| grouping and ordering | #83 |
| the scrollport and the port around it | #84 |
| the shell | #85 |
| the detail pane | #86 |
| the filter surface | #87 |
| the view's shape | #88, and the decision that followed it in #89 |
| search, ⌘K and keyboard | #90 |

What came out of it that is larger than any one child:

- **A board write starts from the file** (`writePuck()`), and the view list is written the
  same way. Before, several paths wrote from a harvest up to an hour old.
- **A link that names a display setting owns the whole display**, so a shared link draws
  the same board for everyone (#89).
- **Escape on a levelled surface goes back one level, and focus survives a rebuild.** Both
  live in `openSurface`/`surfaceLevel`, for every surface, not per panel.
- **Every key handler asks `composing(e)` first.** Escape and Enter during an input-method
  conversion no longer close layers or choose rows.

The open questions: the order followed the risk argument, the write path first. The gate
review (`replace-the-hand-written-lexer-with-a-real-parser`) was done before the later
children, and no child lost a round to a false red from the lookup gate.

Left open from the reviews, as their own pucks or decisions:

- `item-ids-collide-across-owners`, found by the grouping review, waits for a decision.
- Cards are not tab stops, so focus cannot return to the card a puck was opened from (the
  detail pane's outcome). That is a question for the board's keyboard model.

