---
title: "Review the shell: URL, saved views, Sync now, boot"
status: done
tags: [review, ui]
updated: 2026-12-21
created: 2026-09-21
parent: read-the-board-surface-by-surface
order: 60
---

## Goal

**app.js 932–1141, 7220–7400, 8821–9320, 9532–9607 — 1 003 lines.** The frame
around the board.

- 932–1141 `the URL: the query's third face`
- 7220–7305 `sidebar folding`
- 7306–7400 `the view switcher: the title is the control`
- 8821–9028 `saved views`
- 9029–9320 `Sync now: ask CI for a fresher harvest`
- 9532–9581 `boot`
- 9582–9607 `mobile drawer`

**Done looks like:** every URL parameter round-trips, a saved view means the same
thing as the link that produced it, and `Sync now` is read as what it is — an
outward call from a static page.

## Research

The URL is where #9's reachable crashes arrived from: `?sort=constructor` killed
the board and `?view=constructor` blanked it silently. The tables behind those are
fixed; this slice reads the parameter handling itself, and the parameter list is
long — `q`, `view`, `group`, `layout`, `sort`, `done`, `empty`, `collapsed`, and
`#<repo>/<slug>` — all of it strings from outside.

`Sync now` drives `workflow_dispatch` against `sync.yml`. It is the only outward
call the board makes, and the design note beside it is explicit that this is meant
to stay one GitHub primitive with no relay and no always-on service. Worth reading
as an exposure, not just as a feature.

`board.config.json` holds the saved views and is configuration rather than truth,
so a defect here cannot corrupt a puck — but it can commit.

## Open questions

- `?collapsed=` carries group keys that belong to whatever `?group=` is set to and
  are dropped when it changes. What happens to a link where the two disagree?

## Outcome

**2026-12-21.** Two cold reads: one of the URL, boot, the sidebar and the mobile drawer, one
of saved views and `Sync now`. Each finding was reproduced in Chromium through the test
fixture before it was fixed, and each fix has a check in `tests/shell.test.mjs` that fails on
the old code.

- **P1: a saved view was written from the board's copy of the list**, which is up to an
  hour old, and that copy replaced the file's. A view saved in another tab, or a minute
  earlier, was deleted by the next save, which said "✓ Saved" both times. Save, Update,
  Rename, Duplicate and Remove are now changes applied to the list the file holds, one
  write at a time, the same rule `writePuck()` follows for pucks. Entries without a name
  (someone editing by hand) are kept.
- **Two quick clicks on Update** sent two writes against one sha. The second got a 409 and
  reported a failure, calling the config file "the puck", after the first had landed.
- **Sync now reloaded the page over a body edit in progress.** The reload waits now until no
  editor, surface or panel is open and no write is in flight, and the toast says so. If any
  write began after the dispatch, it does not reload at all: the harvest it would load may
  predate the edit, and showed the puck back at its old text under "✓ Synced". Every write
  the board makes is counted for this — a new puck, a delete and an issue were not.
- **`"views": {}` in a hand-edited `board.config.json`** threw and drew nothing.
- **Back after leaving a puck through the sidebar** restored the URL but not the board. A
  history step that changes the query now reads it again.
- **A saved view opened by its link, or reloaded,** was not known as that view. Its edits
  went into the built-in view's display memory and the title said nothing.
- **The Display dot was lit on default boards** (`?view=ready&done=1`, `?layout=list&empty=0`,
  `?view=inbox&group=repo`). It now asks the same question as the URL: is any display key
  written?
- **The closed mobile drawer** stayed in the tab order. It had no `aria-expanded` and did not
  close on Escape, and its New button left it open behind the panel. Escape over a puck now
  closes the drawer only, not the puck as well.

Left as it is: renaming a view onto a name that already exists drops the other view. That
is the save path's rule (one name, one view), and the code says so where it happens.

The open question: a `collapsed` key that can never name a group under the current `group`
is dropped when the link is read — under `status` and `priority`, whose groups are a closed
set. Under the open groupings a key with no pucks today is a group that is empty for now,
and a saved view that folds it is kept as written. A link or a view memory that changes the grouping without
saying anything about folds starts with none.

