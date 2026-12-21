---
title: Review the scrollport and the port around it
status: done
tags: [review, ui]
updated: 2026-12-21
created: 2026-09-21
parent: read-the-board-surface-by-surface
order: 50
---

## Goal

**app.js 2520–4445 — 1 926 lines.** The largest unread block in the file.

- 2520–2690 `one axis per drag`
- 2691–2843 `the chrome above the port is not a dead zone`
- 2844–2880 `overlay primitive`
- 2881–4445 `which box actually scrolls`

**Done looks like:** the scroll and drag behaviour is read against what actually
renders, in a browser, across the three payload sizes the other slices used
(138, 500, 2000 pucks) and on both desktop and mobile layouts.

## Research

`which box actually scrolls` at 1 565 lines is the single biggest section in
app.js and its title says why it is hard: which element owns the scroll depends
on layout, and the answer differs between the board and list layouts and between
desktop and mobile.

`cols: {}` at what was then app.js:4875 — the live prototype defect #9 closed —
was inside this region, and it was found by a quality pass rather than by the
check that was written to find it. That is the only part of this surface anyone
has looked at closely.

## Open questions

- Does any of this have a CI-checkable claim at all, or is it browser-only like
  the behavioural half of #9? If browser-only, say so in the success line rather
  than leaving it implied.

## Outcome

**2026-12-21.** Two cold reads of the region, each checked in Chromium through the test
fixture at 1400×900, 1000×600, 820×1180 (touch) and 390×844 (touch), in both layouts, with
pucks open and surfaces up. No P1: no scroll lock leaks, nothing is left inert, the axis lock
does not stick, and the sheet drags as documented. Every finding below is fixed with a check
in `tests/layers.test.mjs` that fails on the old code, except where noted.

- **Escape inside a panel's picker** — the Repo picker in New puck — fell through to the puck
  behind: the surface deferred to any open panel and the panel to any open surface. A surface
  now knows whether it was opened over a panel.
- **S / P / A** opened their picker with focus left on `<body>`, 28–31 Tabs from the first
  option, with nothing to hand focus back to. The shortcut focuses the field, then the menu.
- **A surface closed in the same task it opened** still added its document listeners a tick
  later. The orphaned Escape handler then swallowed every Escape for the session.
- **A row popover removed by a redraw** (a rollback while it was up) stayed in the register
  of open surfaces. The redraw now closes any surface that is no longer in the page. Nothing
  outside the code can see the ghost, so this one has no test, as the code says.
- **`relockScroll`** read the port between the clear and the fill. It runs after the fill now.
- **Shift+wheel** (Windows, Linux: `deltaY` with `shiftKey`) moved a column down while the
  browser moved the board sideways, and did nothing over the kanban topbar. It is sideways now.
- **A wheel over an open popover** scrolled the board behind it.
- **Puck to puck**, the puck page's tab stop kept the previous puck's answer. It is marked on
  every open.
- **Closing the palette or help over a sheet** left focus on `<body>` under an inert app. It
  goes to the layer now on top.
- **A height-capped search picker** scrolled its shell around its list, taking the search
  field out of view. The list gives up the height; the shell only when the list would keep
  less than a row.
- **Painted hovers** on `.row`, `.fp-row`/`.fp-back`, `.pick-chip.editable` and the rail's
  `.linklike` are behind `(hover: hover)`, swept on a touch tablet as the list's are.

The open question: the scroll and drag behaviour has CI-checkable claims after all. CI runs
Chromium, and `layers.test.mjs` and `chrome.test.mjs` hold them. What CI cannot check is a
real phone's momentum and rubber-banding, which stays a device check.

