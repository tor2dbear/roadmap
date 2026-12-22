---
title: "Review the view's shape: display memory, fields, Display panel"
status: done
tags: [review, ui]
updated: 2026-12-21
created: 2026-09-21
parent: read-the-board-surface-by-surface
order: 90
---

## Goal

**app.js 1142–1489, 1695–2390, 7401–8007 — 1 613 lines.** Three places that decide
the same thing: what a view shows.

- 1142–1489 `the view's display memory`
- 1695–1826 `segmented control: one value out of a small closed set`
- 1827–2390 `which properties a view shows`
- 7401–7450 `theme`
- 7451–8007 `Display: layout · grouping · ordering · what's included wholesale`

**Done looks like:** the three are read together, and the question "where does
this setting actually live" has one answer per setting.

## Research

These are deliberately one slice rather than three. They are far apart in the
file and near each other in meaning — the display memory stores it, `which
properties a view shows` reads it, the Display panel writes it — and reading one
without the others is how a reader ends up confident about a premise that
belongs to a different part of the file.

`segmented control` is a shared primitive used by the panel, included here
because the panel is where its closed sets come from.

## Open questions

- Does display state persist per view, per browser, or in the URL? If more than
  one of those, which wins, and is that written down anywhere?

## Outcome

**2026-12-21.** Two cold reads were made: one of where display state lives and which
source wins, and one of the Display panel, the properties and the segmented control. Each
finding was reproduced in Chromium before it was fixed. Each fix has a check in
`tests/memory.test.mjs` or `tests/displaypanel.test.mjs` that fails on the old code.

- **P1: two tabs erased each other's view memory.** The store was cached at load and written
  back whole.
- **P1: leaving a saved view by Reset to default let the next knob overwrite All's memory.**
  For example, an archive switched on in All pucks was gone. Reaching the plain board now
  restores the built-in view's memory.
- **Your own view memory could make a link land in a saved view.** Changes then stopped
  being remembered, and Update offered to commit them for everyone. A link now lands only in
  a view whose parameters it names itself.
- **An unknown stored theme** (`purple`, `Dark`) was applied, and a dark system rendered
  light. It is now removed.
- **The Display popover jumped to its top on every tick or flip** in a short window. It
  keeps its place within a level now.
- **Focus fell to `<body>`** on every level change and every action, in Display and in
  every other levelled surface. `openSurface` now puts it back on the same control, on a
  new level's first control, or on Back to the row of the level left.
- **The first property tick moved every row 53px.** The note now sits below the list.
- **Reset to default** is drawn only when the dot says something is changed.
- **The segmented control's group is named** (Layout, Theme).
- **`props=none` cards** no longer carry an empty meta row.

Left as they are:

- **A board that only loads writes the store's version stamp.** It is a stamp, not anyone's
  view, so the link rule holds for what it is about.
- **`props=count` under a headless grouping stays in the URL and lights the dot,** though it
  draws nothing. Count is a property of group heads, and the tray's own count is a different
  number. Making Count conditional on the grouping would be a second rule about one key.

**For decision:** a link cannot say "default" for `done`, `empty`, `sort` or `props`. The
writer emits only non-defaults, so a recipient's own memory fills those keys in, and
`?group=repo` from a colleague shows grouping by repo plus the recipient's archive and
sort. The rule as written ("the URL wins, then the view's memory") is per key, and that is
what the board does. The alternative is that a link naming any display key is the whole
display, as a saved view is. That would change what every shared link means, so it is the
owner's call.

The open question: display state lives in three places. The URL wins for the keys it
names. The view's memory (`roadmap-display`, per browser, keyed by view) fills the rest,
and is silent inside a saved view. The defaults fill what neither names. The theme is per
browser and never per view. All of this is written down in CLAUDE.md ("The URL wins, then
the view's memory, then the defaults") and in `docs/ui-decisions.md`, which now also
covers several tabs.

## Sedan dess

**2026-12-22.** The decision above is taken: a link that names any display key owns the whole
display, and what it leaves out is the default rather than the reader's memory. A link naming
none (`?view=ready`, `?q=…`) still opens the view as the reader left it. `readUrl` holds it,
`tests/memory.test.mjs` checks it, and CLAUDE.md and `docs/ui-decisions.md` say so.

